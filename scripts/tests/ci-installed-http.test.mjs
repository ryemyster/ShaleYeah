import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('an extraction invoked by node:test executes its isolated child tests', async (t) => {
  const { standaloneTestEnvironment } = await import('../qualification-installed-http.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'installed-child-tests-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const marker = path.join(root, 'executed');
  const fixture = path.join(root, 'owning.test.mjs');
  await writeFile(fixture, "import test from 'node:test'; import {writeFileSync} from 'node:fs'; test('actual isolated work',()=>writeFileSync(process.env.EXECUTION_MARKER,'executed'));\n");
  const inherited = { ...process.env, NODE_TEST_CONTEXT: 'child-v8', EXECUTION_MARKER: marker };
  execFileSync(process.execPath, ['--test', fixture], { env: standaloneTestEnvironment(inherited), stdio: 'pipe' });
  assert.equal(await readFile(marker, 'utf8'), 'executed');
  assert.equal(inherited.NODE_TEST_CONTEXT, 'child-v8', 'The parent test process keeps its own context');
});

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'installed-http-receipt-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of ['repo/scripts', 'repo/agents/research-analyst/tests/eval', 'wheels', 'npm', 'tool', 'checks'])
    await mkdir(path.join(root, dir), { recursive: true });
  for (const [file, contents] of Object.entries({
    'repo/scripts/qualification-http-peer.mjs': '// exported fixture\n',
    'repo/scripts/qualification-installed-http.mjs': '// exported fixture dependency\n',
    'repo/agents/research-analyst/pyproject.toml': '[project]\nname = "shaleyeah-research-analyst-adk"\n',
    'repo/agents/research-analyst/uv.lock': 'locked employee dependencies\n',
    'repo/agents/research-analyst/tests/eval/performance_profile.json': '{"profileRef":{"id":"research","version":"r1"}}\n',
    'wheels/shaleyeah_research_analyst_adk-0.1.0-py3-none-any.whl': 'actual fixture wheel bytes',
    'npm/shaleyeah-server-research-0.1.0.tgz': 'actual fixture tool archive bytes',
    'tool/package-lock.json': '{"lockfileVersion":3}\n',
  })) await writeFile(path.join(root, file), contents);
  const observation = { unit: 'research', status: 'passed', serverStarts: 9,
    wireAdditionalSuccesses: 12,
    catalog: [{ name: 'read_research_inputs', inputSchemaSha256: 'd'.repeat(64), outputSchemaSha256: 'e'.repeat(64) }],
    callerInputUtilities: [],
    transport: { mode: 'http', protocol: '2026-07-28', mocked: false }, providers: ['gemini', 'anthropic'],
    controls: ['authenticated-discovery', 'anonymous-denied', 'native-work', 'exact-review', 'restart-resume', 'source-revocation']
      .map((id) => ({ id, status: 'passed' })) };
  const options = { repo: path.join(root, 'repo'), root, unit: 'research', server: 'research', agent: 'research-analyst',
    tool: path.join(root, 'tool'), installed: path.join(root, 'tool/node_modules/@shaleyeah/server-research'),
    destination: path.join(root, 'extraction.json'), codeRevision: 'a'.repeat(40),
    env: { GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '2' }, testEnv: { RESEARCH_TEST_PYTHON: '/fixture/python' },
    run: async (command, args, cwd, env) => {
      assert.equal(command, process.execPath);
      assert.ok(args.includes('tests/native-context.test.ts'));
      assert.equal(cwd, path.join(root, 'tool'));
      assert.equal(env.RESEARCH_TEST_TRANSPORT, 'http');
      assert.equal(env.RESEARCH_TEST_HTTP_LAUNCHER, path.join(options.installed, 'examples/local-http.mjs'));
      assert.equal(env.RESEARCH_TEST_PYTHON, '/fixture/python');
      await writeFile(env.RESEARCH_TEST_HTTP_OBSERVATION, JSON.stringify(observation));
    } };
  return { root, options, observation };
}

test('a failed check shows its first failing test, however much output follows', async () => {
  const { failureOutput } = await import('../qualification-installed-http.mjs');
  const tail = 'ok - later test\n'.repeat(5000);
  const shown = failureOutput(`ok 1 - fine\nnot ok 2 - the broken one\n  error: expected 1\n${tail}`);
  assert.match(shown, /not ok 2 - the broken one\n {2}error: expected 1/);
  assert.ok(shown.endsWith(tail.slice(-16000)));
  assert.equal(failureOutput('no tests here'), 'no tests here');
});

test('installed HTTP receipt hashes actual isolated archives, profile and locks after successful execution', async (t) => {
  const { qualifyInstalledHttp } = await import('../qualification-installed-http.mjs');
  const { root, options } = await fixture(t);
  const report = await qualifyInstalledHttp(options);
  assert.equal(report.codeRevision, options.codeRevision);
  assert.equal(report.runId, 123);
  assert.equal(report.runAttempt, 2);
  assert.equal(report.professionalAcceptance, false);
  assert.equal(report.catalog[0].name, 'read_research_inputs');
  const hash = (text) => createHash('sha256').update(text).digest('hex');
  assert.equal(report.installation.employeeWheelSha256, hash('actual fixture wheel bytes'));
  assert.equal(report.installation.toolArchiveSha256, hash('actual fixture tool archive bytes'));
  assert.deepEqual(JSON.parse(await readFile(path.join(root, 'research-installed-http.json'))), report);
});

for (const [name, mutate] of [
  ['missing receipt', (f) => { f.options.run = async () => {}; }],
  ['failed execution', (f) => { f.options.run = async () => { throw new Error('native failed'); }; }],
  ['mocked transport', (f) => { f.observation.transport.mocked = true; }],
  ['foreign unit', (f) => { f.observation.unit = 'foreign'; }],
  ['missing restarts', (f) => { f.observation.serverStarts = 1; }],
  ['failed review', (f) => { f.observation.controls[3].status = 'failed'; }],
]) test(`${name} cannot produce a passing installed HTTP receipt`, async (t) => {
  const { qualifyInstalledHttp } = await import('../qualification-installed-http.mjs');
  const f = await fixture(t); mutate(f);
  await assert.rejects(qualifyInstalledHttp(f.options));
  await assert.rejects(readFile(path.join(f.root, 'research-installed-http.json')), { code: 'ENOENT' });
});
