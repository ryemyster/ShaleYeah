import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const base = '1'.repeat(40);
const head = '2'.repeat(40);
const revision = '3'.repeat(40);
const units = (...selected) => Object.fromEntries(
  ['geologist', 'reporter', 'economist', 'qa', 'reservoir', 'risk', 'legal', 'market', 'title', 'drilling', 'development', 'research', 'infrastructure', 'investment'].map((unit) => [unit, selected.includes(unit)]));
const impact = async (changedPaths, extra = {}) => {
  const { selectImpact } = await import('../ci-impact.mjs');
  return selectImpact({ eventName: 'pull_request', baseSha: base, headSha: head,
    codeRevision: revision, changedPaths, ...extra });
};

test('workspace feedback has an independent job before the final required gate', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const lines = workflow.split('\n');
  const start = lines.indexOf('  workspace:');
  assert.ok(start >= 0, 'Workspace/SDLC checks must start independently of container qualification');
  const end = lines.findIndex((line, i) => i > start && /^  [a-z][a-z-]*:$/.test(line));
  const job = lines.slice(start, end < 0 ? undefined : end).join('\n');
  assert.doesNotMatch(job, /^\s+needs:/m);
  assert.ok(lines.includes('    name: PR checks'), 'Preserve the protected check identity');
});

for (const [file, selected] of [
  ['agents/geologist/app/agent.py', ['geologist']],
  ['servers/geowiz/src/index.ts', ['geologist']],
  ['agents/reporter-agent/docs/ARCHITECTURE.md', ['reporter']],
  ['servers/reporter/src/index.ts', ['reporter']],
  ['agents/economist/tests/eval/cases.json', ['economist']],
  ['servers/econobot/scripts/check-containers.py', ['economist']],
  ['agents/quality-assurance/README.md', ['qa']],
  ['servers/qa-server/src/index.ts', ['qa']],
  ['servers/curve-smith/src/index.ts', ['reservoir']],
  ['agents/reservoir-engineer/app/agent.py', ['reservoir']],
  ['agents/legal-analyst/app/agent.py', ['legal']],
  ['servers/legal/src/index.ts', ['legal']],
  ['agents/market-analyst/app/agent.py', ['market']],
  ['servers/market/src/index.ts', ['market']],
  ['agents/title-analyst/app/agent.py', ['title']],
  ['servers/title/src/index.ts', ['title']],
  ['agents/drilling-engineer/app/context_runtime.py', ['drilling']],
  ['servers/drilling/src/drilling-service.ts', ['drilling']],
  ['agents/development-planner/app/context_runtime.py', ['development']],
  ['servers/development/src/development-service.ts', ['development']],
  ['docs/mvp-release-plan.md', []],
  ['CHANGELOG.md', []],
  ['README.md', []],
  ['agents/research-analyst/app/agent.py', ['research']],
  ['servers/research/src/index.ts', ['research']],
  ['agents/infrastructure-planner/app/agent.py', ['infrastructure']],
  ['servers/infrastructure/src/index.ts', ['infrastructure']],
]) {
  test(`selects actual qualification owners: ${file}`, async () => {
    const plan = await impact([file]);
    assert.equal(plan.full, false);
    assert.deepEqual(plan.units, units(...selected));
    assert.equal(plan.codeRevision, revision);
    assert.equal(plan.baseSha, base);
    assert.equal(plan.headSha, head);
    assert.ok(plan.reasons.length > 0);
  });
}

test('the last thin caller has a required native role owner', async () => {
  for (const file of ['agents/investment-chair/app/agent.py', 'servers/decision/src/index.ts']) {
    const plan = await impact([file]);
    assert.equal(plan.full, false);
    assert.deepEqual(plan.units, units('investment'));
  }
});

test('combines consumers deterministically without duplicate caller work', async () => {
  const files = ['servers/geowiz/src/index.ts', 'agents/economist/app/agent.py',
    'servers/research/src/index.ts', 'agents/research-analyst/app/agent.py'];
  const plan = await impact(files);
  assert.deepEqual(plan.units, units('geologist', 'economist', 'research'));
  assert.deepEqual(plan, await impact([...files].reverse()));
});

const everyone = Object.keys(units());
const selected = (map) => Object.keys(map).filter((unit) => map[unit]);

for (const [file, checks, e2e] of [
  // An employee and its server concern nobody else. Its tests and documents cannot change what is installed.
  ['agents/legal-analyst/app/agent.py', ['legal'], ['legal']],
  ['agents/legal-analyst/tests/test_context.py', ['legal'], []],
  ['agents/legal-analyst/README.md', ['legal'], []],
  ['agents/legal-analyst/docs/DEPLOYMENT.md', ['legal'], []],
  ['agents/legal-analyst/pyproject.toml', ['legal'], ['legal']],
  ['servers/legal/tests/legal.test.ts', ['legal'], []],
  ['servers/legal/scripts/check-containers.py', ['legal'], ['legal']],
  ['servers/legal/tests/extraction/container-report.test.mjs', ['legal'], ['legal']],
  ['servers/legal/Dockerfile', ['legal'], ['legal']],
  // A skill is Markdown that the employee runs.
  ['agents/geologist/app/skills/dataset-review/SKILL.md', ['geologist'], ['geologist']],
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
  ['sdk/tests/events.test.ts', ['geologist'], []],
  ['pnpm-lock.yaml', everyone, ['geologist']],
  ['package.json', everyone, ['geologist']],
  ['turbo.json', everyone, ['geologist']],
  ['scripts/qualify-compositions.py', ['geologist'], ['geologist']],
  // Checked by the workspace job, or by nothing that runs.
  ['scripts/sdlc.mjs', [], []],
  ['scripts/tests/sdlc.test.mjs', [], []],
  ['.github/workflows/gitleaks.yml', [], []],
  ['docs/topology.md', [], []],
  ['SECURITY.md', [], []],
]) {
  test(`runs only what the change can affect: ${file}`, async () => {
    const plan = await impact([file]);
    assert.equal(plan.full, false);
    assert.deepEqual(selected(plan.units), checks);
    assert.deepEqual(selected(plan.e2e), e2e);
  });
}

for (const file of ['.github/actions/install-uv/action.yml', '.github/workflows/ci.yml', '.github/workflows/reference-qualification.yml', 'scripts/ci-impact.mjs',
  'scripts/ci-gates.mjs', '.nvmrc', 'data/samples/production.csv', 'docs/policies/runtime.json', 'future-unit/README.md',
  'agents/new-employee/app/agent.py', 'agents/legal-analyst', 'docs/../sdk/README.md', 'servers/constructor/src/tool.ts',
  'agents/toString/app/agent.py', 'servers/__proto__/src/tool.ts']) {
  test(`the pipeline itself and anything unknown run everything: ${file}`, async () => {
    const plan = await impact([file]);
    assert.equal(plan.full, true);
    assert.deepEqual([selected(plan.units), selected(plan.e2e)], [everyone, everyone]);
  });
}

test('one unknown file is enough to run everything, and a release always does', async () => {
  assert.equal((await impact(['CHANGELOG.md', 'mystery.bin'])).full, true);
  assert.equal((await impact(['CHANGELOG.md'], { baseRef: 'develop' })).full, false);
  assert.deepEqual((await impact(['CHANGELOG.md'], { baseRef: 'main' })).reasons, ['documentation', 'release_target']);
});

test('the list of who uses each shared package matches the manifests', async () => {
  const { SHARED_PACKAGES } = await import('../ci-impact.mjs');
  const { EMPLOYEE_UNITS } = await import('../ci-units.mjs');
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

test('every end-to-end step waits for its own role, and nothing else does', async () => {
  const { e2eInput, UNIT_NAMES } = await import('../ci-impact.mjs');
  const plan = await impact(['servers/legal/src/index.ts']);
  assert.equal(e2eInput(plan), ',legal,');
  assert.equal(e2eInput(await impact(['docs/topology.md'])), ',,');
  assert.equal(e2eInput(await impact(['mystery.bin'])), 'all');
  const workflows = ['reference-qualification', 'ci'].map((name) => readFileSync(new URL(`../../.github/workflows/${name}.yml`, import.meta.url), 'utf8')).join('\n');
  const steps = workflows.split(/\n(?=\s+- (?:name|uses|run):)/);
  for (const unit of UNIT_NAMES) assert.ok(workflows.includes(`',${unit},'`), unit);
  for (const step of steps.filter((text) => /check-(?:extraction|containers|employee-containers)|qualify-compositions/.test(text)))
    assert.match(step, /if: .*contains\((?:inputs|needs\.impact\.outputs)\.e2e, 'all'\)/, step.slice(0, 90));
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

test('a merge that a passed pull request already tested, file for file, is not tested again', async () => {
  const { findTestedRun } = await import('../ci-impact.mjs');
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
  const plan = await impact(undefined, { eventName: 'push', testedRun: 7 });
  assert.deepEqual([plan.full, plan.testedRun, selected(plan.units), plan.reasons], [false, 7, [], ['tested_before']]);
});

test('editing a description does not repeat a passed run, unless the code or its base moved', async () => {
  const { findTestedRun } = await import('../ci-impact.mjs');
  const env = { GITHUB_REPOSITORY: 'owner/repo', GITHUB_SHA: revision, GITHUB_EVENT_NAME: 'pull_request', GITHUB_RUN_ID: '99' };
  const event = { action: 'edited', pull_request: { base: { sha: base }, head: { sha: head } } };
  const ok = { id: 7, status: 'completed', conclusion: 'success', pull_requests: [{ base: { sha: base } }] };
  const find = (changes = {}, run = ok) => findTestedRun({ repoRoot: '.', env, event: { ...event, ...changes }, execute: answers({ runs: [run] }) });
  assert.equal(find(), 7);
  assert.equal(find({ action: 'synchronize' }), null);
  assert.equal(find({}, { ...ok, pull_requests: [{ base: { sha: revision } }] }), null, 'develop moved');
  assert.equal(find({}, { ...ok, id: 99 }), null, 'a run cannot vouch for itself');
});

test('full events, missing comparison and invalid paths cannot omit qualification', async () => {
  for (const extra of [{ eventName: 'push' }, { eventName: 'workflow_dispatch' },
    { eventName: 'unknown' }, { baseSha: null }, { headSha: 'invalid' }]) {
    assert.equal((await impact(['CHANGELOG.md'], extra)).full, true);
  }
  for (const changed of [[], null, [''], ['/absolute/path'], ['docs/../../outside.md']]) {
    assert.equal((await impact(changed)).full, true);
  }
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

test('real Git comparison includes both sides of a rename and deleted paths', async (t) => {
  const fixture = history(t);
  renameSync(path.join(fixture.root, 'CHANGELOG.md'), path.join(fixture.root, 'unknown-name.md'));
  fixture.git('add', '-A');
  fixture.git('commit', '--quiet', '-m', 'fixture rename');
  const current = fixture.git('rev-parse', 'HEAD');
  const { inspectImpact } = await import('../ci-impact.mjs');
  const plan = inspectImpact({ repoRoot: fixture.root, eventName: 'pull_request',
    baseSha: fixture.initial, headSha: current, codeRevision: current });
  assert.equal(plan.full, true, 'The unknown destination cannot hide behind a docs-only deletion');
  assert.equal(plan.changedPathCount, 2);
  assert.equal(plan.codeRevision, current);
});

test('missing history falls back to full; a different checked-out revision is rejected', async (t) => {
  const fixture = history(t);
  const { inspectImpact } = await import('../ci-impact.mjs');
  const args = { repoRoot: fixture.root, eventName: 'pull_request', baseSha: 'f'.repeat(40),
    headSha: fixture.initial, codeRevision: fixture.initial };
  assert.equal(inspectImpact(args).full, true);
  assert.throws(() => inspectImpact({ ...args, codeRevision: 'e'.repeat(40) }), /revision/);
});

test('Actions command emits the same revision-bound plan and excludes event body text', async (t) => {
  const fixture = history(t);
  writeFileSync(path.join(fixture.root, 'CHANGELOG.md'), 'Updated documentation\n');
  fixture.git('add', 'CHANGELOG.md');
  fixture.git('commit', '--quiet', '-m', 'fixture update');
  const current = fixture.git('rev-parse', 'HEAD');
  const eventPath = path.join(fixture.root, 'event.json');
  const output = path.join(fixture.root, 'plan.json');
  const githubOutput = path.join(fixture.root, 'outputs');
  writeFileSync(eventPath, JSON.stringify({ pull_request: { base: { sha: fixture.initial },
    head: { sha: current }, body: 'PRIVATE_EVENT_BODY_FIXTURE' } }));
  const { runImpact } = await import('../ci-impact.mjs');
  const plan = runImpact({ argv: ['--repo', fixture.root, '--output', output],
    env: { GITHUB_EVENT_NAME: 'pull_request', GITHUB_SHA: current,
      GITHUB_EVENT_PATH: eventPath, GITHUB_OUTPUT: githubOutput }, write: () => {} });
  assert.equal(plan.full, false);
  assert.equal(plan.codeRevision, current);
  assert.deepEqual(JSON.parse(readFileSync(output, 'utf8')), plan);
  const outputs = readFileSync(githubOutput, 'utf8');
  assert.ok(outputs.includes(`plan=${JSON.stringify(plan)}\n`));
  assert.ok(outputs.includes('geologist=false\n'));
  assert.ok(!outputs.includes('PRIVATE_EVENT_BODY_FIXTURE'));
  assert.throws(() => runImpact({ argv: ['--repo', fixture.root, '--output', `${output}.bad`],
    env: { GITHUB_SHA: head }, write: () => {} }), /revision/);
  assert.equal(existsSync(`${output}.bad`), false);
});

test('missing or malformed event payload schedules full verification', async (t) => {
  const fixture = history(t);
  const { runImpact } = await import('../ci-impact.mjs');
  const eventPath = path.join(fixture.root, 'event.json');
  for (const payload of [null, '{invalid']) {
    if (payload !== null) writeFileSync(eventPath, payload);
    const plan = runImpact({ argv: ['--repo', fixture.root, '--output', path.join(fixture.root, 'plan.json')],
      env: { GITHUB_EVENT_NAME: 'pull_request', GITHUB_SHA: fixture.initial, GITHUB_EVENT_PATH: eventPath }, write: () => {} });
    assert.equal(plan.full, true);
  }
});
