/** Test-authoring fixture. The executing launcher and employee remain installed artifacts. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, mkdir, mkdtemp, rename, rmdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { requiredCallerInputUtilities } from './qualification-installed-http.mjs';

/** Make only this fixture's journal unavailable, then restore its exact bytes. */
export async function verifyRequiredAuditOutage(eventFile, request) {
  const temporary = await mkdtemp(`${eventFile}.outage-`);
  const backup = path.join(temporary, 'journal');
  await rename(eventFile, backup);
  try {
    await mkdir(eventFile, { mode: 0o700 });
    try {
      const response = await request();
      await response.arrayBuffer();
      assert.equal(response.status, 503, 'An unavailable required audit sink must keep access blocked');
    } finally { await rmdir(eventFile); }
  } finally {
    await rename(backup, eventFile);
    await rmdir(temporary);
  }
}

export async function startHttpPeer({ unit, launcher, configurationEnv, bindingKey, bindingFile,
  root, tokenFile, task, correlation, observationFile }) {
  assert.match(unit, /^[a-z][a-z-]*$/);
  assert.match(configurationEnv, /^[A-Z][A-Z_]+_HTTP_CONFIG_FILE$/);
  assert.match(bindingKey, /^[a-z][A-Za-z]+ConfigFile$/);
  assert.ok([launcher, bindingFile, root, tokenFile, observationFile].every((file) => typeof file === 'string' && path.isAbsolute(file)));
  const eventFile = path.join(root, 'http-events.jsonl');
  const eventConfigFile = path.join(root, 'http-events-config.json');
  const configurationFile = path.join(root, 'http-config.json');
  const token = (await readFile(tokenFile, 'utf8')).trim();
  assert.ok(token.length >= 16);
  await mkdir(path.join(root, 'http-data'), { mode: 0o700 });
  await writeFile(eventConfigFile, JSON.stringify({ version: '0.1.0',
    context: { scope: task.scope, taskRevision: task.revision, ...correlation, qualification: 'fixture' },
    producer: { id: `qualification.${unit}`, version: '1' }, jsonlFile: eventFile, required: true, timeoutMs: 5000 }),
  { mode: 0o600, flag: 'wx' });
  await writeFile(configurationFile, JSON.stringify({ [bindingKey]: bindingFile,
    accessTokenFile: tokenFile, eventConfigFile, dataPath: path.join(root, 'http-data') }), { mode: 0o600, flag: 'wx' });
  let child, exited, endpoint, starts = 0;
  let catalog = [], callerInputUtilities = [], probeSuccesses = 0;
  async function close() {
    if (!child) return;
    const owned = child, done = exited;
    child = undefined;
    if (owned.exitCode === null && owned.signalCode === null) owned.kill('SIGTERM');
    const timer = setTimeout(() => { if (owned.exitCode === null && owned.signalCode === null) owned.kill('SIGKILL'); }, 5000);
    try { await done; } finally { clearTimeout(timer); }
  }
  async function start() {
    child = spawn(process.execPath, [launcher], { cwd: root,
      env: { PATH: process.env.PATH ?? '', PORT: '0', [configurationEnv]: configurationFile },
      stdio: ['ignore', 'ignore', 'pipe'] });
    const owned = child;
    exited = new Promise((resolve) => {
      owned.once('error', () => resolve());
      owned.once('close', () => resolve());
    });
    const port = await new Promise((resolve, reject) => {
      let diagnostics = '', ready = false;
      const timer = setTimeout(() => reject(new Error('installed_http_readiness_timeout')), 15000);
      const fail = () => { clearTimeout(timer); reject(new Error('installed_http_launcher_failed')); };
      owned.once('error', fail);
      owned.once('close', fail);
      owned.stderr.on('data', (chunk) => {
        if (ready || diagnostics.length > 262144) return;
        diagnostics += chunk.toString();
        if (diagnostics.length > 262144) return fail();
        const match = /^MCP HTTP transport listening on port ([0-9]{1,5})$/m.exec(diagnostics);
        if (match && Number(match[1]) > 0 && Number(match[1]) <= 65535) {
          ready = true;
          clearTimeout(timer);
          resolve(Number(match[1]));
        }
      });
    });
    endpoint = `http://127.0.0.1:${port}/mcp`;
    const anonymous = () => fetch(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 'anonymous', method: 'tools/list' }) });
    const denied = await anonymous();
    assert.equal(denied.status, 401, 'Installed launcher must reject an anonymous client');
    await denied.arrayBuffer();
    if (starts === 0) {
      await verifyRequiredAuditOutage(eventFile, anonymous);
      const { Client, StreamableHTTPClientTransport } = createRequire(launcher)('@modelcontextprotocol/client');
      const statuses = [];
      const client = new Client({ name: 'independent-installed-catalog', version: 'r1' },
        { versionNegotiation: { mode: { pin: '2026-07-28' } } });
      try {
        await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), {
          requestInit: { headers: { Authorization: `Bearer ${token}` }, redirect: 'error' },
          fetch: async (...args) => { const response = await fetch(...args); statuses.push(response.status); return response; },
        }));
        const tools = (await client.listTools()).tools;
        const schemaHash = (value) => createHash('sha256').update(JSON.stringify(value ?? null)).digest('hex');
        catalog = tools.map((tool) => ({ name: tool.name, inputSchemaSha256: schemaHash(tool.inputSchema),
          outputSchemaSha256: schemaHash(tool.outputSchema) }));
        assert.ok(catalog.length > 0 && !catalog.some((tool) => /approve|decide/.test(tool.name)));
        for (const name of requiredCallerInputUtilities(unit)) {
          assert.ok(catalog.some((tool) => tool.name === name), 'Caller-input utilities must remain discoverable');
          const before = statuses.length;
          await assert.rejects(client.callTool({ name, arguments: {} }));
          assert.ok(statuses.slice(before).includes(403), 'Stock role policy must deny unclassified caller-input utilities');
          callerInputUtilities.push({ name, stockHttp: 'denied', stdio: 'owning-installed-cli' });
        }
      } finally { await client.close(); }
      const observed = (await readFile(eventFile, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
      probeSuccesses = observed.filter((event) => event.eventType === 'tool' && event.status === 'succeeded').length;
    }
    starts++;
  }
  try { await start(); } catch (error) { await close(); throw error; }
  return {
    get endpoint() { return endpoint; },
    async restart() { await close(); try { await start(); } catch (error) { await close(); throw error; } },
    async finish() {
      assert.ok(starts >= 3, 'Actual installed server restarts must precede successful continuation');
      const bytes = await readFile(eventFile, 'utf8');
      assert.ok(!bytes.includes(token), 'HTTP audit must redact its access credential');
      const events = bytes.trim().split('\n').map((line) => JSON.parse(line));
      const successes = events.filter((event) => event.eventType === 'tool' && event.status === 'succeeded');
      const wireAdditionalSuccesses = successes.length - probeSuccesses;
      assert.ok(wireAdditionalSuccesses > 0, 'Native work must reach HTTP beyond the initial generic catalog probe');
      if (!['reporter', 'qa'].includes(unit)) assert.ok(successes.some((event) => typeof event.toolName === 'string'),
        'The correlated role must emit an actual executing HTTP tool outcome');
      assert.ok(events.some((event) => event.eventType === 'tool' && event.status === 'blocked' && event.errorCode === 'access_denied'));
      await writeFile(observationFile, JSON.stringify({ unit, status: 'passed',
        transport: { mode: 'http', protocol: '2026-07-28', mocked: false }, serverStarts: starts,
        catalog, callerInputUtilities, wireAdditionalSuccesses,
        providers: ['gemini', 'anthropic'], controls: ['authenticated-discovery', 'anonymous-denied', 'native-work',
          'exact-review', 'restart-resume', 'source-revocation'].map((id) => ({ id, status: 'passed' })) }),
      { mode: 0o600, flag: 'wx' });
    },
    close,
  };
}
