import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { END_TO_END_ON_CHANGE, UNIT_NAMES, changedAgent, changedFiles, findTestedRun, roleList, rolesIn, runImpact, selectImpact, sharedJobs } from '../ci-impact.mjs';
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
  ['servers/curve-smith/src/configuration.ts', ['reservoir'], ['reservoir']],
  ['servers/econobot/src/configuration.ts', ['economist'], ['economist']],
  ['servers/risk-analysis/src/configuration.ts', ['risk'], ['risk']],
  ['servers/title/src/configuration.ts', ['title'], ['title']],
  ['servers/legal/src/configuration.ts', ['legal'], ['legal']],
  ['servers/market/src/configuration.ts', ['market'], ['market']],
  // Shared code: the Geologist uses all of it, and stands for the others. They follow in the weekly run.
  ['sdk/employee/shaleyeah_employee/context.py', ['geologist'], ['geologist']],
  ['sdk/python/shaleyeah_mcp/client.py', ['geologist'], ['geologist']],
  ['sdk/src/model-provider.ts', ['geologist'], ['geologist']],
  ['sdk/package.json', ['geologist'], ['geologist']],
  ['contracts/schemas/work-product.json', ['geologist'], ['geologist']],
  ['evaluations/shaleyeah_evaluations/metrics.py', ['geologist'], ['geologist']],
  ['connectors/src/runtime.ts', ['geologist'], ['geologist']],
  ['turbo.json', ['geologist'], ['geologist']],
  ['tsconfig.base.json', ['geologist'], ['geologist']],
  ['scripts/qualify-compositions.py', ['geologist'], ['geologist']],
  ['sdk/employee/tests/test_memory.py', ['geologist'], []],
  ['connectors/tests/geology.test.ts', ['geologist'], []],
  ['sdk/CHANGELOG.md', [], []],
  ['sdk/employee/docs/MEMORY.md', [], []],
  // Library versions can break any role.
  ['pnpm-lock.yaml', everyone, END_TO_END_ON_CHANGE],
  ['pnpm-workspace.yaml', everyone, END_TO_END_ON_CHANGE],
  ['sdk/employee/uv.lock', everyone, END_TO_END_ON_CHANGE],
  ['evaluations/uv.lock', everyone, END_TO_END_ON_CHANGE],
  // Checked by the workspace job, or by nothing that runs.
  ['scripts/sdlc.mjs', [], []],
  ['package.json', [], []],
  ['.gitignore', [], []],
  ['.jscpd.json', [], []],
  ['.github/dependabot.yml', [], []],
  ['scripts/tests/sdlc.test.mjs', [], []],
  ['.github/workflows/gitleaks.yml', [], []],
  ['docs/topology.md', [], []],
  ['SECURITY.md', [], []],
  // The pipeline itself, and anything unknown: every role's checks.
  ...['.github/actions/install-uv/action.yml', '.github/workflows/ci.yml', '.github/workflows/reference-qualification.yml', 'scripts/ci-impact.mjs', 'scripts/ci-agents.json',
    '.nvmrc', 'data/samples/production.csv', 'future-unit/README.md', 'agents/new-employee/app/agent.py', 'agents/legal-analyst',
    'docs/../sdk/README.md', 'servers/constructor/src/tool.ts', 'agents/toString/app/agent.py', 'servers/__proto__/src/tool.ts',
  ].map((name) => [name, everyone, END_TO_END_ON_CHANGE]),
]) {
  test(`runs only what the change can affect: ${file}`, () => {
    assert.deepEqual([plan([file]).checks, plan([file]).e2e], [checks, e2e]);
  });
}

test('several files add up, in any order', () => {
  const files = ['servers/geowiz/src/index.ts', 'agents/economist/app/agent.py', 'servers/research/README.md', 'CHANGELOG.md'];
  assert.deepEqual([plan(files).checks, plan(files).e2e], [['geologist', 'economist', 'research'], ['geologist', 'economist']]);
  assert.deepEqual(plan(files), plan([...files].reverse()));
  assert.deepEqual(plan(['CHANGELOG.md', 'mystery.bin']).checks, everyone);
});

const list = readFileSync(new URL('../ci-agents.json', import.meta.url), 'utf8');
/** The list with changed rows. A change of null removes the row. */
const listWith = (changes) => JSON.stringify(JSON.parse(list).flatMap((row) => changes[row.unit] === null ? [] : [{ ...row, ...changes[row.unit] }]));

test("a change to one agent's own row checks that agent end to end, and anything else checks everyone", () => {
  // The other value than today's, so that the test does not depend on which milestones have started.
  const switched = (unit) => ({ endToEnd: !JSON.parse(list).find((row) => row.unit === unit).endToEnd });
  assert.equal(changedAgent(list, listWith({ drilling: switched('drilling') })), 'drilling');
  assert.equal(changedAgent(listWith({ drilling: null }), list), 'drilling', 'a new agent');
  for (const [before, after] of [[list, list], [list, listWith({ drilling: switched('drilling'), research: switched('research') })], [list, listWith({ drilling: null })],
    [listWith({ drilling: null }), listWith({ research: null })], [undefined, list], ['{}', list], [list, 'invalid'], [list, listWith({ drilling: { prefix: '' } })]])
    assert.equal(changedAgent(before, after), null);
  const files = ['scripts/ci-agents.json', 'CHANGELOG.md'];
  assert.deepEqual([plan(files, { listedAgent: 'drilling' }).checks, plan(files, { listedAgent: 'drilling' }).reasons], [['drilling'], ['documentation', 'listed:drilling']]);
  for (const listedAgent of [null, undefined, 'nobody', 'constructor']) assert.deepEqual(plan(files, { listedAgent }).checks, everyone);
});

// The first change of a milestone, as it was merged: its files, with the list where it is today.
for (const [pull, unit, others, files] of [
  [1135, 'risk', ['geologist', 'economist', 'reservoir'], ['sdk/src/local-binding.ts', 'servers/curve-smith/src/configuration.ts', 'servers/econobot/src/configuration.ts', 'servers/risk-analysis/src/risk-service.ts']],
  [1151, 'title', ['geologist'], ['sdk/src/quote.ts', 'servers/title/src/title-service.ts']],
  [1152, 'legal', ['geologist'], ['sdk/src/local-binding.ts', 'agents/legal-analyst/.agents-cli-spec.md', 'servers/legal/src/legal-service.ts']],
  [1199, 'market', [], ['agents/market-analyst/tests/eval/run_qualification.py', 'servers/market/src/market-service.ts', 'docs/mvp-release-plan.md']],
]) test(`#${pull} would check ${[unit, ...others].join(', ')} today, and not all fourteen`, () => {
  const listedAgent = changedAgent(listWith({ [unit]: { endToEnd: false } }), list);
  assert.deepEqual(plan(['scripts/ci-agents.json'], { listedAgent }).checks, [unit], 'the change to the list alone');
  const whole = plan(['scripts/ci-agents.json', 'scripts/tests/ci-impact.test.mjs', 'CHANGELOG.md', 'docs/ci.md', ...files], { listedAgent });
  assert.deepEqual([...whole.checks].sort(), [unit, ...others].sort());
  assert.deepEqual(whole.e2e, whole.checks);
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

const tree = 'a'.repeat(40);
const own = 100;
/** Looks for an earlier run, with a stand-in for `gh`, `git` and `sleep`. `runs` may be one list per question. */
function find({ eventName = 'push', branch = 'develop', runs = [], pulls, action, fail = false }) {
  const answers = Array.isArray(runs[0]) ? [...runs] : [runs];
  const waits = [];
  const execute = (command, args) => {
    if (command === 'git') return `${tree}\n`;
    if (command === 'sleep') { waits.push(args[0]); return ''; }
    if (fail) throw new Error('API unavailable');
    if (args.at(-1).includes('/pulls')) return JSON.stringify(pulls ?? [{ merge_commit_sha: revision, merged_at: '2026-12-22T00:00:00Z', head: { sha: head } }]);
    return JSON.stringify({ workflow_runs: answers.length > 1 ? answers.shift() : answers[0] });
  };
  const env = { GITHUB_REPOSITORY: 'owner/repo', GITHUB_SHA: revision, GITHUB_EVENT_NAME: eventName, GITHUB_REF_NAME: branch, GITHUB_RUN_ID: String(own) };
  const event = { action, pull_request: { base: { sha: base, ref: branch }, head: { sha: head } } };
  return { run: findTestedRun({ repoRoot: '.', env, event, execute }), waits: waits.length };
}
const passed = { id: 7, event: 'pull_request', status: 'completed', conclusion: 'success', head_branch: 'issue-1-x', head_sha: head,
  head_commit: { tree_id: tree }, head_repository: { full_name: 'owner/repo' } };

test('files that an earlier run tested are not tested again', () => {
  assert.deepEqual(find({ runs: [passed] }), { run: 7, waits: 0 });
  assert.equal(find({ eventName: 'pull_request', action: 'edited', runs: [passed] }).run, 7, 'an edited description');
  assert.equal(find({ eventName: 'pull_request', action: 'opened', runs: [{ ...passed, event: 'workflow_dispatch' }] }).run, 7, 'a run by hand before the pull request');
  assert.deepEqual(plan(undefined, { eventName: 'push', testedRun: 7 }), { checks: [], e2e: [], reasons: ['tested_before'], testedRun: 7 });
});

test('a merge before the checks have finished waits for them, and does not repeat them', () => {
  const running = { ...passed, status: 'in_progress', conclusion: null };
  assert.deepEqual(find({ runs: [[running], [running], [passed]] }), { run: 7, waits: 2 });
  assert.deepEqual(find({ runs: [[running], [{ ...passed, conclusion: 'failure' }]] }), { run: null, waits: 1 }, 'it failed, so test');
  const never = find({ runs: [running] });
  assert.ok(never.run === null && never.waits > 10 && never.waits < 200, 'the wait ends');
  assert.deepEqual(find({ runs: [{ ...running, id: own + 1 }] }), { run: null, waits: 0 }, 'two runs never wait for each other');
});

test('the same files under another commit count only if every role was tested', () => {
  const elsewhere = { ...passed, head_sha: 'c'.repeat(40) };
  for (const branch of ['develop', 'main']) {
    assert.equal(find({ branch, runs: [{ ...elsewhere, event: 'workflow_dispatch' }] }).run, 7, 'a run by hand');
    assert.equal(find({ branch, runs: [{ ...elsewhere, head_branch: 'develop' }] }).run, 7, 'the pull request from develop to main');
    // That run may have tested fewer roles than this change needs.
    assert.equal(find({ branch, runs: [elsewhere] }).run, null, 'a pull request to develop');
  }
});

test('main needs a run of every role; a lighter one does not count', () => {
  const main = (run) => find({ branch: 'main', runs: [run] }).run;
  assert.equal(main({ ...passed, head_branch: 'develop' }), 7, 'the pull request from develop to main');
  assert.equal(main({ ...passed, event: 'workflow_dispatch' }), 7);
  assert.equal(main(passed), null, 'a pull request to develop');
  assert.equal(main({ ...passed, head_branch: 'develop', head_repository: { full_name: 'somebody/repo' } }), null, 'the develop branch of a fork');
  assert.equal(find({ eventName: 'pull_request', branch: 'main', action: 'opened', runs: [{ ...passed, event: 'push', head_branch: 'develop' }] }).run, null, 'a push to develop');
});

test('any doubt means test', () => {
  const failed = { ...passed, id: 8, conclusion: 'failure' };
  for (const head_commit of [{ tree_id: 'b'.repeat(40) }, {}, null]) assert.equal(find({ runs: [{ ...passed, head_commit }] }).run, null, 'other files');
  assert.equal(find({ runs: [failed, passed] }).run, null, 'a newer run failed');
  assert.equal(find({ runs: [{ ...failed, conclusion: 'cancelled' }, passed] }).run, 7, 'a cancelled run says nothing');
  assert.equal(find({ runs: [] }).run, null);
  assert.equal(find({ runs: [passed], pulls: [] }).run, null, 'pushed without a pull request');
  assert.equal(find({ runs: [passed], pulls: [{ merge_commit_sha: revision, merged_at: null, head: { sha: head } }] }).run, null);
  assert.equal(find({ runs: [passed], fail: true }).run, null, 'no answer from GitHub');
  for (const eventName of ['workflow_dispatch', 'schedule']) assert.equal(find({ eventName, runs: [passed] }).run, null, 'started on purpose');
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
  assert.equal(run(sha), 'checks=,,\ne2e=,,\nagents=[]\nend-to-end=[]\ntested=false\n');
  assert.equal(readFileSync(summary, 'utf8'), 'Checks: none. End to end: none. Why: documentation.\n');
  const all = `checks=${roleList(everyone)}\ne2e=${roleList(everyone)}\nagents=${JSON.stringify(sharedJobs(everyone))}\nend-to-end=${JSON.stringify(sharedJobs(everyone))}\ntested=false\n`;
  assert.equal(run({ ...sha, base: { ...sha.base, ref: 'main' } }), all);
  assert.equal(run(null), all, 'an unreadable event runs everything');

  // One new row in the list, read from both commits.
  mkdirSync(path.join(root, 'scripts'));
  const agentList = path.join(root, 'scripts/ci-agents.json');
  const commit = (text) => { writeFileSync(agentList, text); git('add', 'scripts'); git('commit', '--quiet', '-m', 'fixture list'); return git('rev-parse', 'HEAD'); };
  const before = commit(listWith({ drilling: { endToEnd: false } })), after = commit(listWith({ drilling: { endToEnd: true } }));
  assert.match(run({ base: { sha: before, ref: 'develop' }, head: { sha: after } }), /^checks=,drilling,\n/);
  assert.equal(run({ base: { sha: initial, ref: 'develop' }, head: { sha: before } }).split('\n')[0], `checks=${roleList(everyone)}`, 'the list is new');
});
