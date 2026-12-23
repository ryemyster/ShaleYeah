import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { selectImpact } from '../ci-impact.mjs';
import { loadUnitInventory } from '../ci-units.mjs';
const inventory = loadUnitInventory(process.cwd());
const source = 'a'.repeat(40), revision = 'b'.repeat(40);
function fixture(eventName = 'pull_request', files = ['scripts/ci-results.mjs']) {
  const plan = selectImpact({ eventName, codeRevision: revision, headSha: source,
    baseSha: 'c'.repeat(40), changedPaths: files });
  const run = { id: 123, run_attempt: 2, head_sha: eventName === 'pull_request' ? source : revision,
    event: eventName, path: '.github/workflows/ci.yml', html_url: 'https://github.com/ryemyster/ShaleYeah/actions/runs/123' };
  const jobs = inventory.map((unit, i) => ({ id: i + 1, name: unit.jobName, run_id: 123,
    run_attempt: 2, head_sha: run.head_sha, status: 'completed',
    conclusion: plan.units[unit.unit] ? 'success' : 'skipped' }));
  let id = 100;
  const artifacts = inventory.filter((unit) => plan.units[unit.unit]).flatMap((unit) => unit.artifactPrefixes.map((prefix) => ({
    id: id++, name: `${prefix}-123-2`, size_in_bytes: 100, digest: `sha256:${'d'.repeat(64)}`,
    expired: false, workflow_run: { id: 123, head_sha: run.head_sha },
  })));
  return { plan, inventory, run, jobs, artifacts, repository: 'ryemyster/ShaleYeah', runId: 123, runAttempt: 2, codeRevision: revision };
}

test('all fourteen actual outcomes bind source SHA, tested SHA, run attempt, profiles, locks and artifact metadata', async () => {
  const { buildResultMatrix } = await import('../ci-results.mjs');
  const report = buildResultMatrix(fixture());
  assert.equal(report.passed, true);
  assert.equal(report.units.length, 14);
  assert.equal(report.sourceRevision, source);
  assert.equal(report.codeRevision, revision);
  assert.equal(report.professionalAcceptanceEstablishedByThisRun, false);
  for (const row of report.units) {
    assert.equal(row.status, 'qualification-passed');
    assert.ok(row.job.id && row.artifacts.length);
    assert.match(row.profileSha256, /^[a-f0-9]{64}$/);
    assert.match(row.agentLockSha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(row.profileRef, inventory.find((unit) => unit.unit === row.unit).profileRef);
  }
  const push = fixture('push');
  assert.equal(buildResultMatrix(push).passed, true);
});

for (const status of ['failure', 'cancelled', 'skipped', 'timed_out', null]) {
  test(`selected role outcome ${status} cannot be hidden by thirteen successful roles`, async () => {
    const { buildResultMatrix } = await import('../ci-results.mjs');
    const input = fixture(); input.jobs[0].conclusion = status;
    const report = buildResultMatrix(input);
    assert.equal(report.passed, false);
    assert.notEqual(report.units[0].status, 'qualification-passed');
  });
}

test('a role that ran only its quick checks passes without claiming a fresh qualification', async () => {
  const { buildResultMatrix, renderResultSummary } = await import('../ci-results.mjs');
  const input = fixture('pull_request', ['sdk/src/events.ts']);
  const without = (prefix) => ({ ...input, artifacts: input.artifacts.filter(({ name }) => !name.startsWith(prefix)) });
  const report = buildResultMatrix(input);
  const row = (unit) => report.units.find((item) => item.unit === unit);
  assert.equal(report.passed, true);
  assert.deepEqual([row('legal').status, row('legal').freshQualification], ['checks-passed', false]);
  assert.deepEqual([row('geologist').status, row('geologist').freshQualification], ['qualification-passed', true]);
  assert.match(renderResultSummary(report), /quick checks/);
  assert.equal(buildResultMatrix(without('legal-qualification')).passed, false, 'quick checks still publish their scorecard');
  assert.equal(buildResultMatrix(without('reference-extraction')).passed, false, 'the reference pair ran end to end');
  const quick = fixture('pull_request', ['agents/geologist/tests/test_service.py']);
  quick.artifacts = quick.artifacts.filter(({ name }) => !name.startsWith('reference-extraction'));
  assert.equal(buildResultMatrix(quick).passed, true, 'without the end-to-end part there is no such artifact');
});

test('a reused result names the run that tested the files and claims nothing itself', async () => {
  const { buildResultMatrix, renderResultSummary } = await import('../ci-results.mjs');
  const input = fixture('push');
  input.plan = selectImpact({ eventName: 'push', codeRevision: revision, testedRun: 77 });
  input.jobs = input.jobs.map((job) => ({ ...job, conclusion: 'skipped' }));
  const report = buildResultMatrix({ ...input, artifacts: [] });
  assert.deepEqual([report.passed, report.testedRun], [true, 77]);
  assert.ok(report.units.every((row) => row.status === 'unaffected' && !row.freshQualification));
  assert.match(renderResultSummary(report), /already passed in run 77/);
});

test('missing, duplicate, stale and incomplete jobs or artifacts fail closed', async () => {
  const { buildResultMatrix } = await import('../ci-results.mjs');
  for (const mutate of [
    (v) => v.jobs.shift(),
    (v) => v.jobs.push({ ...v.jobs[0], id: 99 }),
    (v) => { v.jobs[0].run_attempt = 1; },
    (v) => { v.jobs[0].head_sha = 'e'.repeat(40); },
    (v) => { v.jobs[0].status = 'in_progress'; },
    (v) => v.artifacts.shift(),
    (v) => v.artifacts.push({ ...v.artifacts[0], id: 999 }),
    (v) => { v.artifacts[0].expired = true; },
    (v) => { v.artifacts[0].size_in_bytes = 0; },
    (v) => { v.artifacts[0].workflow_run.id = 999; },
    (v) => { v.artifacts[0].workflow_run.head_sha = 'f'.repeat(40); },
    (v) => { v.artifacts[0].digest = null; },
  ]) {
    const input = fixture(); mutate(input);
    assert.equal(buildResultMatrix(input).passed, false);
  }
});

test('after "re-run failed jobs", a job that did not run again keeps its own evidence, and nothing else counts', async () => {
  const { buildResultMatrix } = await import('../ci-results.mjs');
  // GitHub lists such a job under the new attempt with its first times. Its artifact keeps the old name.
  const kept = (created = '2026-12-22T19:50:00Z', name) => {
    const input = fixture();
    const [first] = input.inventory;
    Object.assign(input.jobs[0], { started_at: '2026-12-22T19:40:00Z', completed_at: '2026-12-22T19:55:00Z' });
    for (const prefix of first.artifactPrefixes) {
      const artifact = input.artifacts.find((item) => item.name === `${prefix}-123-2`);
      Object.assign(artifact, { name: name ?? `${prefix}-123-1`, created_at: created });
    }
    return input;
  };
  const report = buildResultMatrix(kept());
  assert.equal(report.passed, true);
  assert.deepEqual(new Set(report.units[0].artifacts.map((item) => item.attempt)), new Set([1]));
  assert.deepEqual(new Set(report.units[1].artifacts.map((item) => item.attempt)), new Set([2]));

  assert.equal(buildResultMatrix(kept('2026-12-22T19:39:59Z')).passed, false, 'made before the job started');
  assert.equal(buildResultMatrix(kept('2026-12-22T19:55:01Z')).passed, false, 'made after the job ended');
  assert.equal(buildResultMatrix(kept(null)).passed, false, 'without a time');
  assert.equal(buildResultMatrix(kept('2026-12-22T19:50:00Z', 'reference-qualification-123-3')).passed, false, 'a later attempt');
  const failed = kept(); failed.jobs[0].conclusion = 'failure';
  assert.equal(buildResultMatrix(failed).passed, false, 'the job itself must have passed');
});

test('run identity cannot substitute a different event, workflow, attempt or PR source SHA', async () => {
  const { buildResultMatrix } = await import('../ci-results.mjs');
  for (const mutate of [
    (v) => { v.run.id = 999; }, (v) => { v.run.run_attempt = 1; },
    (v) => { v.run.path = '.github/workflows/other.yml'; },
    (v) => { v.run.event = 'push'; }, (v) => { v.run.head_sha = revision; },
    (v) => { v.codeRevision = source; },
  ]) {
    const input = fixture(); mutate(input);
    assert.throws(() => buildResultMatrix(input));
  }
});

test('unaffected skips are visible and never described as fresh passing qualification', async () => {
  const { buildResultMatrix } = await import('../ci-results.mjs');
  const input = fixture('pull_request', ['README.md']);
  const report = buildResultMatrix(input);
  assert.equal(report.passed, true);
  assert.ok(report.units.every((row) => row.status === 'unaffected' && !row.freshQualification));
  input.jobs[0].conclusion = 'failure';
  assert.equal(buildResultMatrix(input).passed, false);
});

test('Actions evidence collection includes every page and pins the requested run attempt', async () => {
  const { collectRunEvidence } = await import('../ci-results.mjs');
  const input = fixture(), calls = [];
  const execute = (bin, args) => {
    calls.push([bin, ...args]);
    const endpoint = args.find((arg) => arg.startsWith('repos/'));
    if (endpoint.endsWith('/jobs?per_page=100')) return JSON.stringify([{ jobs: input.jobs.slice(0, 8) }, { jobs: input.jobs.slice(8) }]);
    if (endpoint.endsWith('/artifacts?per_page=100')) return JSON.stringify([{ artifacts: input.artifacts }]);
    return JSON.stringify(input.run);
  };
  assert.deepEqual(collectRunEvidence({ ...input, execute }), { run: input.run, jobs: input.jobs, artifacts: input.artifacts });
  assert.equal(calls.length, 3);
  assert.ok(calls[1].some((arg) => arg.includes('/attempts/2/jobs')));
  assert.deepEqual(calls[1].slice(-2), ['--paginate', '--slurp']);
  assert.throws(() => collectRunEvidence({ ...input, repository: '../outside', execute }));
  assert.throws(() => collectRunEvidence({ ...input, execute: () => '[]' }));
  assert.throws(() => collectRunEvidence({ ...input, execute: () => { throw new Error('fixture outage'); } }));
});

test('the Actions entry point publishes actual results or an explicit nonpassing infrastructure report', async (t) => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { runResults, renderResultSummary } = await import('../ci-results.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'ci-results-run-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const input = fixture();
  const actual = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  input.codeRevision = actual; input.plan.codeRevision = actual;
  const output = path.join(directory, 'results.json'), summary = path.join(directory, 'summary.md');
  const env = { GITHUB_REPOSITORY: input.repository, GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '2',
    GITHUB_SHA: actual, CI_PLAN_JSON: JSON.stringify(input.plan), GITHUB_STEP_SUMMARY: summary };
  const options = { argv: ['--output', output], env, collect: () => input, write: () => {} };
  assert.equal(runResults(options).passed, true);
  assert.equal(JSON.parse(readFileSync(output, 'utf8')).units.length, 14);
  assert.match(readFileSync(summary, 'utf8'), /Fourteen-role CI results/);
  const report = runResults({ ...options, collect: () => { throw new Error('PRIVATE_FAKE_CREDENTIAL'); } });
  assert.equal(report.passed, false);
  assert.equal(report.infrastructureStatus, 'evidence-unavailable-or-invalid');
  assert.ok(report.units.every((row) => row.status === 'infrastructure-unavailable'));
  assert.doesNotMatch(readFileSync(output, 'utf8'), /PRIVATE_FAKE_CREDENTIAL/);
  assert.match(renderResultSummary(report), /unavailable/);
  assert.equal(runResults({ ...options, env: { ...env, GITHUB_SHA: 'f'.repeat(40) } }).passed, false);
  assert.equal(runResults({ ...options, env: { ...env, CI_PLAN_JSON: 'invalid' } }).passed, false);
  assert.throws(() => runResults({ ...options, argv: [] }), /output/);
});
