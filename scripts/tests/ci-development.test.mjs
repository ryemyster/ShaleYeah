import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { selectImpact } from '../ci-impact.mjs';
import { assertGate } from '../ci-gates.mjs';

const codeRevision = 'a'.repeat(40);
const planFor = (file, eventName = 'pull_request') => selectImpact({ eventName, codeRevision,
  baseSha: 'b'.repeat(40), headSha: 'c'.repeat(40), changedPaths: [file] });

test('Development agent and backend changes select full employee qualification instead of obsolete caller work', () => {
  for (const file of ['agents/development-planner/app/context_runtime.py', 'servers/development/src/review-workflow.ts']) {
    const plan = planFor(file);
    assert.equal(plan.full, false);
    assert.equal(plan.units.development, true);
    assert.deepEqual(Object.entries(plan.units).filter(([, selected]) => selected).map(([unit]) => unit), ['development']);
    assert.deepEqual(plan.callers, []);
  }
});

test('full push/manual and shared inputs require Development independently of the remaining caller', () => {
  for (const plan of [planFor('CHANGELOG.md', 'push'), planFor('CHANGELOG.md', 'workflow_dispatch'), planFor('evaluations/shaleyeah_evaluations/development.py')]) {
    assert.equal(plan.full, true);
    assert.equal(plan.units.development, true);
    assert.equal(plan.callers.length, 0);
    assert.ok(!plan.callers.includes('development-planner'));
  }
});

test('other passing roles, missing Development results or false reusable flags cannot waive selected qualification', () => {
  const plan = planFor('servers/development/src/index.ts');
  const results = { reference: 'skipped', reporter: 'skipped', economist: 'skipped', reservoir: 'skipped', risk: 'skipped', legal: 'skipped', market: 'skipped', title: 'skipped', drilling: 'skipped', development: 'success', research: 'skipped', infrastructure: 'skipped', investment: 'skipped', 'protocol-callers': 'skipped' };
  const inputs = { geologist: false, reporter: false, economist: false, reservoir: false, risk: false, legal: false, market: false, title: false, drilling: false, development: true, research: false, infrastructure: false, investment: false, callers: '[]' };
  assert.doesNotThrow(() => assertGate({ scope: 'reference', plan, results, codeRevision, inputs }));
  for (const result of ['failure', 'cancelled', 'skipped', undefined])
    assert.throws(() => assertGate({ scope: 'reference', plan, results: { ...results, development: result }, codeRevision, inputs }), /development/);
  assert.throws(() => assertGate({ scope: 'reference', plan, results, codeRevision, inputs: { ...inputs, development: false, research: false } }), /input/);
});

test('hosted Development job keeps native HTTP, external, installed, artifact and trace grading checks required', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/reference-qualification.yml', import.meta.url), 'utf8');
  const start = workflow.indexOf('\n  development:\n');
  assert.ok(start >= 0);
  const end = workflow.indexOf('\n  protocol-callers:\n', start);
  assert.ok(end > start);
  const job = workflow.slice(start, end);
  assert.match(job, /if: inputs\.development/);
  assert.match(job, /uv run --locked pytest -q --cov=app --cov-fail-under=90/);
  assert.match(job, /run: pnpm --dir servers\/development test/);
  for (const step of ['grade_local_google.py', 'verify_cli_grade.py', 'check-extraction.mjs']) assert.ok(job.includes(step));
  assert.doesNotMatch(job, /check-containers|container-report|Docker|docker|development-containers/);
  assert.doesNotMatch(job, /continue-on-error|--deselect|--ignore|test-name-pattern/);
  assert.match(workflow, /needs: \[economist, reservoir, risk, legal, market, title, drilling, development, research, infrastructure, investment, protocol-callers, reference, reporter\]/);
});

test('Development qualification has no Docker prerequisites or displaced image tooling', () => {
  const server = JSON.parse(readFileSync(new URL('../../servers/development/package.json', import.meta.url), 'utf8'));
  assert.doesNotMatch(server.scripts['test:extraction'], /container|docker/i);
  for (const file of ['agents/development-planner/Dockerfile', 'servers/development/Dockerfile',
    'servers/development/scripts/check-containers.py', 'servers/development/tests/extraction/container-report.test.mjs',
    'servers/development/tests/extraction/pair-fixture.ts', 'servers/development/tests/extraction/generic-client.mjs'])
    assert.equal(existsSync(new URL(`../../${file}`, import.meta.url)), false, file);
  const extraction = readFileSync(new URL('../../servers/development/scripts/check-extraction.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(extraction, /docker|pair-fixture|generic-client\.mjs/i);
});

test('the reusable workflow preserves one root job section and each existing job exactly once', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/reference-qualification.yml', import.meta.url), 'utf8');
  assert.equal([...workflow.matchAll(/^jobs:$/gm)].length, 1);
  const jobs = [...workflow.slice(workflow.indexOf('\njobs:\n')).matchAll(/^  ([a-z][a-z-]*):$/gm)].map((match) => match[1]);
  assert.equal(new Set(jobs).size, jobs.length);
  assert.deepEqual([...jobs].sort(), ['economist', 'reservoir', 'risk', 'legal', 'market', 'title', 'drilling', 'development', 'research', 'infrastructure', 'investment', 'protocol-callers', 'reference', 'reporter', 'qualification-gate'].sort());
});
