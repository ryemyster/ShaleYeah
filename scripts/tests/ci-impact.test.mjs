import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { END_TO_END_ON_CHANGE, SHARED_PACKAGES, UNIT_NAMES, changedFiles, findTestedRun, roleList, rolesIn, runImpact, selectImpact } from '../ci-impact.mjs';
import { EMPLOYEE_UNITS } from '../ci-units.mjs';

const base = '1'.repeat(40);
const head = '2'.repeat(40);
const revision = '3'.repeat(40);
const everyone = UNIT_NAMES;
const plan = (changedPaths, extra = {}) => selectImpact({ eventName: 'pull_request', branch: 'develop', baseSha: base, headSha: head, changedPaths, ...extra });

for (const { unit, agentDir, serverDir } of EMPLOYEE_UNITS) {
  test(`a change to ${unit} concerns nobody else`, () => {
    const e2e = END_TO_END_ON_CHANGE.includes(unit) ? [unit] : [];
    for (const file of [`${agentDir}/app/agent.py`, `${agentDir}/pyproject.toml`, `${serverDir}/src/index.ts`, `${serverDir}/scripts/check-extraction.mjs`])
      assert.deepEqual([plan([file]).checks, plan([file]).e2e], [[unit], e2e], file);
    for (const file of [`${agentDir}/README.md`, `${agentDir}/docs/DEPLOYMENT.md`, `${agentDir}/.env.example`, `${agentDir}/tests/test_agent.py`, `${serverDir}/tests/tool.test.ts`])
      assert.deepEqual([plan([file]).checks, plan([file]).e2e], [[unit], []], file);
  });
}

for (const [file, checks, e2e] of [
  // A skill is Markdown that the employee runs, and the extraction tests are themselves the end-to-end run.
  ['agents/geologist/app/skills/dataset-review/SKILL.md', ['geologist'], ['geologist']],
  ['servers/geowiz/tests/extraction/pair.py', ['geologist'], ['geologist']],
  ['servers/geowiz/Dockerfile', ['geologist'], ['geologist']],
  // Shared code: everyone who uses it, and one pair end to end.
  ['sdk/employee/shaleyeah_employee/context.py', everyone, ['geologist']],
  ['sdk/python/shaleyeah_mcp/client.py', everyone, ['geologist']],
  ['sdk/src/model-provider.ts', everyone, ['geologist']],
  ['contracts/schemas/work-product.json', everyone, ['geologist']],
  ['evaluations/shaleyeah_evaluations/metrics.py', everyone, ['geologist']],
  ['connectors/src/runtime.ts', everyone.filter((unit) => !['reporter', 'qa'].includes(unit)), ['geologist']],
  ['connectors/src/geology/dlis.ts', ['geologist'], ['geologist']],
  ['connectors/tests/geology.test.ts', ['geologist'], []],
  ['sdk/employee/tests/test_memory.py', ['geologist'], []],
  ['pnpm-lock.yaml', everyone, ['geologist']],
  ['turbo.json', everyone, ['geologist']],
  ['scripts/qualify-compositions.py', ['geologist'], ['geologist']],
  // Checked by the workspace job, or by nothing that runs.
  ['scripts/sdlc.mjs', [], []],
  ['scripts/tests/sdlc.test.mjs', [], []],
  ['.github/workflows/gitleaks.yml', [], []],
  ['docs/topology.md', [], []],
  ['SECURITY.md', [], []],
  // The pipeline itself, and anything unknown: every role's checks.
  ...['.github/actions/install-uv/action.yml', '.github/workflows/ci.yml', '.github/workflows/reference-qualification.yml', 'scripts/ci-impact.mjs',
    '.nvmrc', '.gitignore', 'data/samples/production.csv', 'future-unit/README.md', 'agents/new-employee/app/agent.py', 'agents/legal-analyst',
    'docs/../sdk/README.md', 'servers/constructor/src/tool.ts', 'agents/toString/app/agent.py', 'servers/__proto__/src/tool.ts',
  ].map((name) => [name, everyone, ['geologist']]),
]) {
  test(`runs only what the change can affect: ${file}`, () => {
    assert.deepEqual([plan([file]).checks, plan([file]).e2e], [checks, e2e]);
  });
}

test('several files add up, in any order', () => {
  const files = ['servers/geowiz/src/index.ts', 'agents/economist/app/agent.py', 'servers/research/README.md', 'CHANGELOG.md'];
  assert.deepEqual([plan(files).checks, plan(files).e2e], [['geologist', 'economist', 'research'], ['geologist']]);
  assert.deepEqual(plan(files), plan([...files].reverse()));
  assert.deepEqual(plan(['CHANGELOG.md', 'mystery.bin']).checks, everyone);
});

test('a release, a run by hand and anything unclear about the event run every role end to end', () => {
  for (const extra of [{ branch: 'main' }, { branch: undefined }, { eventName: 'push', branch: 'main' }, { eventName: 'workflow_dispatch' },
    { eventName: 'schedule' }, { eventName: undefined }])
    assert.deepEqual([plan(['CHANGELOG.md'], extra).checks, plan(['CHANGELOG.md'], extra).e2e], [everyone, everyone], JSON.stringify(extra));
});

test('a push to develop, or a comparison that Git cannot make, checks every role', () => {
  for (const [files, extra] of [[['CHANGELOG.md'], { eventName: 'push' }], [['CHANGELOG.md'], { baseSha: null }], [['CHANGELOG.md'], { headSha: 'invalid' }],
    [[], {}], [null, {}], [[''], {}], [['/absolute/path'], {}]])
    assert.deepEqual([plan(files, extra).checks, plan(files, extra).e2e], [everyone, END_TO_END_ON_CHANGE], JSON.stringify([files, extra]));
});

test('role lists survive the trip through a workflow', () => {
  assert.equal(roleList(['legal', 'risk']), ',legal,risk,');
  for (const units of [[], ['legal'], ['legal', 'risk'], everyone]) assert.deepEqual(rolesIn(roleList(units)), units);
  assert.deepEqual(rolesIn(undefined), everyone, 'without a list, everyone');
  for (const list of ['legal', ',legal', ',nobody,']) assert.throws(() => rolesIn(list), /invalid_role_list/);
});

test('the list of who uses each shared package matches the manifests', () => {
  const text = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
  const users = (find) => EMPLOYEE_UNITS.filter(find).map(({ unit }) => unit);
  const server = (name) => users(({ serverDir }) => text(`${serverDir}/package.json`).includes(`"@shaleyeah/${name}"`));
  assert.deepEqual(server('connectors'), SHARED_PACKAGES.connectors);
  assert.deepEqual(server('sdk'), SHARED_PACKAGES.sdk);
  assert.deepEqual(server('contracts'), SHARED_PACKAGES.contracts);
  assert.deepEqual(users(({ agentDir }) => text(`${agentDir}/pyproject.toml`).includes('shaleyeah-evaluations')), SHARED_PACKAGES.evaluations);
  const geology = execFileSync('git', ['grep', '-lE', '@shaleyeah/connectors/(geology|access)', '--', 'servers/*.ts'], { encoding: 'utf8' });
  assert.deepEqual(geology.trim().split('\n').map((file) => file.split('/')[1]).filter((name, at, all) => all.indexOf(name) === at), ['geowiz']);
});

/** A stand-in for `gh api` and `git rev-parse`. */
function answers({ tree = 'a'.repeat(40), headTree = tree, runs, pulls, fail = false }) {
  return (command, args) => {
    if (command === 'git') return `${tree}\n`;
    if (fail) throw new Error('API unavailable');
    const path_ = args.at(-1);
    if (path_.includes('/pulls')) return JSON.stringify(pulls);
    if (path_.includes('/git/commits/')) return JSON.stringify({ tree: { sha: headTree } });
    return JSON.stringify({ workflow_runs: runs });
  };
}

test('a merge that a passed pull request already tested, file for file, is not tested again', () => {
  const env = { GITHUB_REPOSITORY: 'owner/repo', GITHUB_SHA: revision, GITHUB_EVENT_NAME: 'push', GITHUB_RUN_ID: '99' };
  const pulls = [{ merge_commit_sha: revision, merged_at: '2026-12-22T00:00:00Z', head: { sha: head } }];
  const ok = { id: 7, status: 'completed', conclusion: 'success' };
  const find = (given) => findTestedRun({ repoRoot: '.', env, event: {}, execute: answers({ runs: [ok], pulls, ...given }) });
  assert.equal(find({}), 7);
  assert.equal(find({ headTree: 'b'.repeat(40) }), null, 'other files');
  assert.equal(find({ runs: [{ ...ok, id: 8, conclusion: 'failure' }, ok] }), null, 'a newer run failed');
  assert.equal(find({ runs: [{ ...ok, id: 8, status: 'in_progress', conclusion: null }, ok] }), null, 'a newer run is not finished');
  assert.equal(find({ runs: [] }), null);
  assert.equal(find({ pulls: [] }), null, 'pushed without a pull request');
  assert.equal(find({ pulls: [{ ...pulls[0], merged_at: null }] }), null);
  assert.equal(find({ fail: true }), null, 'no answer means test everything');
  assert.deepEqual(plan(undefined, { eventName: 'push', testedRun: 7 }), { checks: [], e2e: [], reasons: ['tested_before'], testedRun: 7 });
});

test('editing a description does not repeat a passed run, unless the code or its base moved', () => {
  const env = { GITHUB_REPOSITORY: 'owner/repo', GITHUB_SHA: revision, GITHUB_EVENT_NAME: 'pull_request', GITHUB_RUN_ID: '99' };
  const event = { action: 'edited', pull_request: { base: { sha: base }, head: { sha: head } } };
  const ok = { id: 7, status: 'completed', conclusion: 'success', pull_requests: [{ base: { sha: base } }] };
  const find = (changes = {}, run = ok) => findTestedRun({ repoRoot: '.', env, event: { ...event, ...changes }, execute: answers({ runs: [run] }) });
  assert.equal(find(), 7);
  assert.equal(find({ action: 'synchronize' }), null);
  assert.equal(find({ changes: { base: { ref: { from: 'develop' } } } }), null, 'now for main, which needs every role');
  assert.equal(find({}, { ...ok, pull_requests: [{ base: { sha: revision } }] }), null, 'develop moved');
  assert.equal(find({}, { ...ok, id: 99 }), null, 'a run cannot vouch for itself');
});

function history(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'shale-ci-history-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '--quiet');
  git('config', 'user.name', 'CI fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  writeFileSync(path.join(root, 'CHANGELOG.md'), 'Original documentation\n');
  git('add', 'CHANGELOG.md');
  git('commit', '--quiet', '-m', 'fixture baseline');
  const initial = git('rev-parse', 'HEAD');
  return { root, git, initial };
}

test('a renamed file counts under both names, and missing history is no answer', (t) => {
  const { root, git, initial } = history(t);
  renameSync(path.join(root, 'CHANGELOG.md'), path.join(root, 'unknown-name.md'));
  git('add', '-A');
  git('commit', '--quiet', '-m', 'fixture rename');
  const current = git('rev-parse', 'HEAD');
  assert.deepEqual(changedFiles({ repoRoot: root, baseSha: initial, headSha: current }), ['CHANGELOG.md', 'unknown-name.md']);
  assert.equal(changedFiles({ repoRoot: root, baseSha: 'f'.repeat(40), headSha: current }), null);
  assert.equal(changedFiles({ repoRoot: root, baseSha: current, headSha: initial }), null, 'the head must contain the base');
});

test('the command gives the workflow its lists and says why, without any text of the event', (t) => {
  const { root, git, initial } = history(t);
  writeFileSync(path.join(root, 'CHANGELOG.md'), 'Updated documentation\n');
  git('commit', '--quiet', '-am', 'fixture update');
  const [eventPath, output, summary] = ['event.json', 'outputs', 'summary'].map((name) => path.join(root, name));
  const run = (pull) => {
    writeFileSync(eventPath, pull ? JSON.stringify({ pull_request: { body: 'PRIVATE_BODY', ...pull } }) : '{invalid');
    writeFileSync(output, '');
    runImpact({ repoRoot: root, write: () => {}, execute: () => { throw new Error('no API'); },
      env: { GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: eventPath, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary } });
    return readFileSync(output, 'utf8');
  };
  const sha = { base: { sha: initial, ref: 'develop' }, head: { sha: git('rev-parse', 'HEAD') } };
  assert.equal(run(sha), 'checks=,,\ne2e=,,\n');
  assert.equal(readFileSync(summary, 'utf8'), 'Checks: none. End to end: none. Why: documentation.\n');
  assert.equal(run({ ...sha, base: { ...sha.base, ref: 'main' } }), `checks=${roleList(everyone)}\ne2e=${roleList(everyone)}\n`);
  assert.equal(run(null), `checks=${roleList(everyone)}\ne2e=${roleList(everyone)}\n`, 'an unreadable event runs everything');
});
