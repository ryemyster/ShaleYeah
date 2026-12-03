import assert from 'node:assert/strict';
import { constants } from 'node:fs';
import { mkdtemp, open, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { startHttpPeer } from '../qualification-http-peer.mjs';

test('HTTP fixture startup failure closes its owned process and exposes no raw launcher diagnostics', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'qualification-http-failure-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const launcher = path.join(root, 'failed-launcher.mjs'), tokenFile = path.join(root, 'token');
  await writeFile(launcher, 'console.error("PRIVATE_CREDENTIAL_IN_DIAGNOSTICS"); process.exitCode = 1;\n');
  await writeFile(tokenFile, 'fixture-only-access-credential', { mode: 0o600 });
  await assert.rejects(startHttpPeer({ unit: 'research', launcher, configurationEnv: 'RESEARCH_HTTP_CONFIG_FILE',
    bindingKey: 'researchConfigFile', bindingFile: path.join(root, 'binding.json'), root, tokenFile,
    task: { scope: { customerId: 'fixture', assetId: 'well', taskId: 'task', employeeId: 'research' }, revision: 'r1' },
    correlation: { runId: 'fixture', traceId: 'a'.repeat(32) }, observationFile: path.join(root, 'observation.json') }),
  (error) => error.message === 'installed_http_launcher_failed' && !error.message.includes('PRIVATE_CREDENTIAL'));
});

test('the authoring HTTP fixture refuses undeclared configuration and relative launcher paths before starting a process', async () => {
  await assert.rejects(startHttpPeer({ unit: 'research', launcher: 'relative.mjs', configurationEnv: 'RESEARCH_HTTP_CONFIG_FILE',
    bindingKey: 'researchConfigFile' }));
  await assert.rejects(startHttpPeer({ unit: '../foreign', configurationEnv: 'RESEARCH_HTTP_CONFIG_FILE' }));
});

for (const status of [401, 503]) test(`required audit outage needs HTTP 503 and restores its owned journal after HTTP ${status}`, async (t) => {
  const { verifyRequiredAuditOutage } = await import('../qualification-http-peer.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qualification-audit-outage-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const eventFile = path.join(root, 'http-events.jsonl');
  await writeFile(eventFile, 'retained private audit\n', { mode: 0o600 });
  let probes = 0;
  const probe = verifyRequiredAuditOutage(eventFile, async () => {
    probes++;
    assert.equal((await stat(eventFile)).isDirectory(), true, 'The required audit sink is actually unavailable');
    return new Response('bounded denial', { status });
  });
  if (status === 503) await probe;
  else await assert.rejects(probe);
  assert.equal(probes, 1);
  const restored = await open(eventFile, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    assert.equal((await restored.stat()).isFile(), true);
    assert.equal(await restored.readFile('utf8'), 'retained private audit\n');
  } finally { await restored.close(); }
});
