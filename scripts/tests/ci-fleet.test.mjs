import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import * as impact from '../ci-impact.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const owners = [
  ['geologist', 'geologist', 'geowiz', 'reference'],
  ['reporter', 'reporter-agent', 'reporter', 'reporter'],
  ['economist', 'economist', 'econobot', 'economist'],
  ['qa', 'quality-assurance', 'qa-server', 'qa-observed-qualification'],
  ['reservoir', 'reservoir-engineer', 'curve-smith', 'reservoir'],
  ['risk', 'risk-analyst', 'risk-analysis', 'risk'],
  ['legal', 'legal-analyst', 'legal', 'legal'],
  ['market', 'market-analyst', 'market', 'market'],
  ['title', 'title-analyst', 'title', 'title'],
  ['drilling', 'drilling-engineer', 'drilling', 'drilling'],
  ['development', 'development-planner', 'development', 'development'],
  ['research', 'research-analyst', 'research', 'research'],
  ['infrastructure', 'infrastructure-planner', 'infrastructure', 'infrastructure'],
  ['investment', 'investment-chair', 'decision', 'investment'],
];
const alternateGuards = new Set(['reporter', 'economist', 'qa']);
const guard = (unit) => alternateGuards.has(unit) ? 'test_package_shape.py' : 'test_adk_project_shape.py';
const revision = 'a'.repeat(40);
const planFor = (file, eventName = 'pull_request') => impact.selectImpact({ eventName, codeRevision: revision,
  baseSha: 'b'.repeat(40), headSha: 'c'.repeat(40), changedPaths: [file] });
const workflow = (file) => readFileSync(path.join(root, '.github/workflows', file), 'utf8');
function jobBlock(text, name) {
  const marker = `\n  ${name}:\n`;
  const start = text.indexOf(marker);
  assert.ok(start >= 0, `Missing job ${name}`);
  const rest = text.slice(start + marker.length);
  const end = rest.search(/\n  [a-z][a-z-]*:\n/);
  return end < 0 ? rest : rest.slice(0, end);
}
function fixture() {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'ci-fleet-inventory-'));
  const files = owners.flatMap(([unit, agent, server]) => [
    `agents/${agent}/app/agent.py`, `agents/${agent}/pyproject.toml`, `agents/${agent}/uv.lock`,
    `agents/${agent}/tests/${guard(unit)}`, `agents/${agent}/tests/eval/performance_profile.json`,
    `servers/${server}/package.json`,
  ]).concat(['.github/workflows/ci.yml', '.github/workflows/reference-qualification.yml']);
  for (const file of files) {
    mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    copyFileSync(path.join(root, file), path.join(directory, file));
  }
  return { directory, close: () => rmSync(directory, { recursive: true, force: true }) };
}

test('all fourteen existing Python and MCP owners select their native role; shared changes, unknown files and pushes select all', () => {
  for (const [unit, agent, server] of owners) {
    for (const file of [`agents/${agent}/app/agent.py`, `servers/${server}/src/index.ts`]) {
      const plan = planFor(file);
      assert.equal(plan.full, false, file);
      assert.deepEqual(Object.keys(plan.units).filter((name) => plan.units[name]), [unit], `${file} concerns nobody else`);
      assert.deepEqual(Object.keys(plan.e2e).filter((name) => plan.e2e[name]), [unit], file);
    }
  }
  const shared = planFor('sdk/employee/shaleyeah_employee/models.py');
  assert.equal(shared.full, false);
  assert.ok(Object.values(shared.units).every(Boolean));
  assert.deepEqual(Object.keys(shared.e2e).filter((name) => shared.e2e[name]), ['geologist'], 'one reference pair runs end to end');
  for (const plan of [planFor('unknown-runtime/config.json'), planFor('README.md', 'push')]) {
    assert.equal(plan.full, true);
    assert.equal(Object.keys(plan.units).length, 14);
    assert.ok(Object.values(plan.units).every(Boolean) && Object.values(plan.e2e).every(Boolean));
  }
});

test('the current CI plan retires generic callers as a versioned contract change', () => {
  assert.equal(impact.PLAN_KIND, 'shaleyeah.ci-impact/v3');
  assert.equal(Object.hasOwn(impact, 'CALLER_ROLES'), false);
  assert.equal(Object.hasOwn(planFor('README.md'), 'callers'), false);
});

test('the fleet inventory registers actual profile, lock, package and existing shape-guard paths for all fourteen roles', async () => {
  const { loadUnitInventory } = await import('../ci-units.mjs');
  const inventory = loadUnitInventory(root);
  assert.deepEqual(inventory.map((unit) => unit.unit), owners.map(([unit]) => unit));
  for (const [unit, agent, server] of owners) {
    const row = inventory.find((row) => row.unit === unit);
    assert.equal(row.agentDir, `agents/${agent}`);
    assert.equal(row.serverDir, `servers/${server}`);
    assert.equal(row.shapeGuard, `agents/${agent}/tests/${guard(unit)}`);
    assert.match(row.profileSha256, /^[a-f0-9]{64}$/);
    assert.match(row.agentLockSha256, /^[a-f0-9]{64}$/);
    assert.ok(row.profileRef.id && row.profileRef.version);
  }
});

test('missing profiles, foreign profile roles and missing declared shape guards fail the inventory audit', async () => {
  const { loadUnitInventory } = await import('../ci-units.mjs');
  for (const mutate of [
    (dir) => rmSync(path.join(dir, 'agents/investment-chair/tests/eval/performance_profile.json')),
    (dir) => {
      const file = path.join(dir, 'agents/investment-chair/tests/eval/performance_profile.json');
      const profile = JSON.parse(readFileSync(file, 'utf8'));
      profile.roleId = 'geologist';
      writeFileSync(file, JSON.stringify(profile));
    },
    (dir) => rmSync(path.join(dir, 'agents/reporter-agent/tests/test_package_shape.py')),
    (dir) => writeFileSync(path.join(dir, 'agents/economist/package.json'), '{}'),
    (dir) => {
      const file = path.join(dir, 'servers/reporter/package.json');
      const manifest = JSON.parse(readFileSync(file, 'utf8'));
      manifest.scripts['test:coverage'] = manifest.scripts['test:coverage'].replace('tests/*.test.ts', 'tests/partial.test.ts');
      writeFileSync(file, JSON.stringify(manifest));
    },
  ]) {
    const f = fixture();
    try {
      assert.doesNotThrow(() => loadUnitInventory(f.directory));
      mutate(f.directory);
      assert.throws(() => loadUnitInventory(f.directory));
    }
    finally { f.close(); }
  }
});

test('workspace execution delegates only complete owning suites and retains shared, Geowiz and unknown tests', async () => {
  const { loadUnitInventory, planWorkspaceTests } = await import('../ci-units.mjs');
  const inventory = loadUnitInventory(root);
  const dirs = [...owners.map(([, , server]) => `servers/${server}`), 'sdk', 'contracts', 'connectors', 'orchestrator'];
  const packages = dirs.map((dir) => {
    const manifest = JSON.parse(readFileSync(path.join(root, dir, 'package.json'), 'utf8'));
    return { dir, name: manifest.name, testScript: manifest.scripts?.test ?? null };
  });
  const selected = planWorkspaceTests({ inventory, packages });
  assert.deepEqual(selected.run.map((row) => row.dir).sort(), ['connectors', 'contracts', 'sdk', 'servers/geowiz']);
  assert.equal(selected.delegated.length, 13);
  assert.deepEqual(selected.notApplicable.map((row) => row.dir), ['orchestrator']);
  const extra = { dir: 'servers/new-tool', name: '@shaleyeah/server-new-tool', testScript: 'node --test' };
  assert.ok(planWorkspaceTests({ inventory, packages: [...packages, extra] }).run.some((row) => row.dir === extra.dir));
  assert.throws(() => planWorkspaceTests({ inventory, packages: [...packages, { ...extra, testScript: null }] }));
  assert.throws(() => planWorkspaceTests({ inventory, packages: packages.filter((row) => row.dir !== 'servers/decision') }));
});

test('every native job explicitly discovers the complete Python tests directory without omission flags', () => {
  for (const [unit, , , job] of owners) {
    const text = workflow(unit === 'qa' ? 'ci.yml' : 'reference-qualification.yml');
    const block = jobBlock(text, job);
    assert.match(block, /\bpytest\s+tests(?:\s|$)/, unit);
    assert.doesNotMatch(block, /continue-on-error|--deselect|--ignore|test-name-pattern/, unit);
  }
});

test('CI, CodeQL and secret workflows supersede PR events while preserving unique merged push identities', () => {
  for (const file of ['ci.yml', 'codeql.yml', 'gitleaks.yml']) {
    const text = workflow(file);
    const block = text.match(/^concurrency:\n([\s\S]*?)(?=^\S|(?![\s\S]))/m)?.[1] ?? '';
    for (const field of ['github.workflow', 'github.event_name', 'github.event.pull_request.number', 'github.ref', 'github.sha'])
      assert.ok(block.includes(field), `${file}: ${field}`);
    assert.match(block, /cancel-in-progress:\s*\$\{\{\s*github\.event_name\s*==\s*'pull_request'\s*\}\}/, file);
  }
});

test('obsolete generic-caller job and driver are removed; matrix and explicit workspace ownership are wired', () => {
  assert.equal(existsSync(path.join(root, 'scripts/ci-python-callers.mjs')), false);
  assert.doesNotMatch(workflow('reference-qualification.yml'), /protocol-callers:|inputs\.callers/);
  const main = workflow('ci.yml');
  assert.match(main, /ci-results\.mjs/);
  assert.match(main, /ci-workspace-tests\.mjs/);
  assert.match(main, /actions:\s*read/);
});

test('a PR runs the shared suites, its own server and nothing it cannot affect', async () => {
  const { loadUnitInventory, planWorkspaceTests } = await import('../ci-units.mjs');
  const inventory = loadUnitInventory(root);
  const dirs = [...owners.map(([, , server]) => `servers/${server}`), 'sdk', 'contracts', 'connectors', 'orchestrator'];
  const packages = dirs.map((dir) => {
    const manifest = JSON.parse(readFileSync(path.join(root, dir, 'package.json'), 'utf8'));
    return { dir, name: manifest.name, testScript: manifest.scripts?.test ?? null };
  });
  const selectedUnits = Object.fromEntries(owners.map(([unit]) => [unit, false]));
  const docs = planWorkspaceTests({ inventory, packages, selectedUnits });
  assert.equal(docs.delegated.length, 0);
  assert.deepEqual(docs.run.map((row) => row.dir), ['sdk', 'contracts', 'connectors']);
  assert.equal(docs.notApplicable.filter((row) => row.reason === 'unaffected-by-this-change').length, 14);
  selectedUnits.investment = true;
  const narrow = planWorkspaceTests({ inventory, packages, selectedUnits });
  assert.deepEqual(narrow.delegated.map((row) => row.unit), ['investment']);
  assert.equal(narrow.run.length, 3);
  selectedUnits.geologist = true;
  assert.ok(planWorkspaceTests({ inventory, packages, selectedUnits }).run.some((row) => row.dir === 'servers/geowiz'));
  assert.throws(() => planWorkspaceTests({ inventory, packages, selectedUnits: {} }));
});
