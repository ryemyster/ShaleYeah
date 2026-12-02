import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { selectImpact } from '../ci-impact.mjs';
import { assertGate } from '../ci-gates.mjs';

const codeRevision = 'a'.repeat(40);
const planFor = (file, eventName = 'pull_request') => selectImpact({ eventName, codeRevision,
  baseSha: 'b'.repeat(40), headSha: 'c'.repeat(40), changedPaths: [file] });

test('Infrastructure source and agent changes require employee qualification instead of the displaced thin caller', () => {
  for (const file of ['agents/infrastructure-planner/app/context_runtime.py', 'servers/infrastructure/src/review-workflow.ts']) {
    const plan = planFor(file);
    assert.equal(plan.full, false);
    assert.deepEqual(Object.entries(plan.units).filter(([, selected]) => selected).map(([unit]) => unit), ['infrastructure']);
    assert.deepEqual(plan.callers, []);
  }
});
test('shared changes and actual merged pushes retain mandatory Infrastructure checks', () => {
  for (const plan of [planFor('CHANGELOG.md', 'push'), planFor('evaluations/shaleyeah_evaluations/infrastructure.py')]) {
    assert.equal(plan.full, true);
    assert.equal(plan.units.infrastructure, true);
    assert.equal(plan.callers.length, 0);
  }
});
test('a missing, skipped or failed Infrastructure result cannot hide behind passing roles', () => {
  const plan = planFor('servers/infrastructure/src/index.ts');
  const results = { reference: 'skipped', reporter: 'skipped', economist: 'skipped', reservoir: 'skipped', risk: 'skipped', legal: 'skipped', market: 'skipped', title: 'skipped', drilling: 'skipped', development: 'skipped', research: 'skipped', infrastructure: 'success', investment: 'skipped', 'protocol-callers': 'skipped' };
  const inputs = { geologist: false, reporter: false, economist: false, reservoir: false, risk: false, legal: false, market: false, title: false, drilling: false, development: false, research: false, infrastructure: true, investment: false, callers: '[]' };
  assert.doesNotThrow(() => assertGate({ scope: 'reference', plan, results, codeRevision, inputs }));
  for (const result of ['failure', 'cancelled', 'skipped', undefined])
    assert.throws(() => assertGate({ scope: 'reference', plan, results: { ...results, infrastructure: result }, codeRevision, inputs }), /infrastructure/);
});
test('the Infrastructure job runs native, actual output, wheel/archive and configured grading without waived checks', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/reference-qualification.yml', import.meta.url), 'utf8');
  const start = workflow.indexOf('\n  infrastructure:\n');
  assert.ok(start >= 0);
  const job = workflow.slice(start, workflow.indexOf('\n  protocol-callers:\n', start));
  for (const step of ['pytest -q --cov=app --cov-fail-under=90', 'servers/infrastructure test', 'grade_local_google.py', 'verify_cli_grade.py', 'check-extraction.mjs']) assert.ok(job.includes(step), step);
  assert.doesNotMatch(job, /continue-on-error|--deselect|--ignore|test-name-pattern|check-containers/);
});
