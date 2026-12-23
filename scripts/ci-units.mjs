import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

/** Role, employee package, tool server and CI job. */
const definitions = [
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

export const EMPLOYEE_UNITS = Object.freeze(definitions.map(([unit, agent, server, job]) => Object.freeze({
  unit, agentDir: `agents/${agent}`, serverDir: `servers/${server}`, job,
  workflow: unit === 'qa' ? '.github/workflows/ci.yml' : '.github/workflows/reference-qualification.yml',
  shapeGuard: `agents/${agent}/tests/${['reporter', 'economist', 'qa'].includes(unit) ? 'test_package_shape.py' : 'test_adk_project_shape.py'}`,
  serverPackage: `@shaleyeah/server-${unit === 'qa' ? 'qa' : server}`,
  ownerScript: ['reporter', 'qa'].includes(unit) ? 'test:coverage' : 'test',
  ownsFullSuite: unit !== 'geologist',
})));

function fail(reason) { throw new Error(reason); }
function read(root, relative) {
  const file = path.join(root, relative);
  if (!existsSync(file) || !statSync(file).isFile()) fail(`unit_file_missing:${relative}`);
  return readFileSync(file);
}
function json(bytes, reason) {
  try { return JSON.parse(bytes.toString('utf8')); } catch { return fail(reason); }
}
function jobBody(text, name) {
  const marker = `\n  ${name}:\n`;
  const start = text.indexOf(marker);
  if (start < 0) fail(`missing_role_job:${name}`);
  const rest = text.slice(start + marker.length);
  const end = rest.search(/\n  [a-z][a-z-]*:\n/);
  return end < 0 ? rest : rest.slice(0, end);
}
function steps(body) {
  const markers = [...body.matchAll(/^([ ]+)- (?:name|uses|run):/gm)];
  if (!markers.length) fail('missing_role_steps');
  const indent = Math.min(...markers.map((match) => match[1].length));
  const boundaries = markers.filter((match) => match[1].length === indent);
  return boundaries.map((match, index) => body.slice(match.index, boundaries[index + 1]?.index ?? body.length));
}
function command(step, value) {
  return step.split('\n').some((line) => [value, `run: ${value}`, `- run: ${value}`].includes(line.trim()));
}
function directory(step, value) { return step.split('\n').some((line) => line.trim() === `working-directory: ${value}`); }
function withoutCoverage(value) {
  return value.replace(/(?:^|\s)--(?:experimental-test-coverage|test-coverage-lines=\d+|test-coverage-include=\S+)/g, '').trim().replace(/\s+/g, ' ');
}

/** Registration and executable-command ownership; detailed evaluator validity remains in the owning jobs. */
export function loadUnitInventory(repoRoot) {
  const knownAgents = new Set(EMPLOYEE_UNITS.map((unit) => unit.agentDir));
  for (const entry of readdirSync(path.join(repoRoot, 'agents'), { withFileTypes: true })) {
    const relative = `agents/${entry.name}`;
    if (entry.isDirectory() && existsSync(path.join(repoRoot, relative, 'pyproject.toml')) && !knownAgents.has(relative))
      fail(`unregistered_python_unit:${relative}`);
  }
  return EMPLOYEE_UNITS.map((unit) => {
    for (const surface of ['package.json', 'tsconfig.json', 'biome.json', 'src/agent', 'dist/agent'])
      if (existsSync(path.join(repoRoot, unit.agentDir, surface))) fail(`displaced_agent_surface:${unit.unit}:${surface}`);
    for (const file of [`${unit.agentDir}/app/agent.py`, `${unit.agentDir}/pyproject.toml`, unit.shapeGuard]) read(repoRoot, file);
    const manifest = json(read(repoRoot, `${unit.serverDir}/package.json`), `invalid_server_manifest:${unit.unit}`);
    if (manifest.name !== unit.serverPackage || typeof manifest.scripts?.test !== 'string' || !manifest.scripts.test.trim())
      fail(`invalid_server_manifest:${unit.unit}`);
    const body = jobBody(read(repoRoot, unit.workflow).toString('utf8'), unit.job);
    const roleSteps = steps(body);
    if (!roleSteps.some((step) => directory(step, unit.agentDir) && /\buv run\b[^\n]*\bpytest tests(?:\s|$)/.test(step)))
      fail(`incomplete_native_test_scope:${unit.unit}`);
    if (unit.ownsFullSuite) {
      const owner = manifest.scripts[unit.ownerScript];
      const effective = owner === 'pnpm test' ? manifest.scripts.test : owner;
      if (typeof effective !== 'string' || withoutCoverage(effective) !== withoutCoverage(manifest.scripts.test) ||
          !/--test-coverage-lines=(?:9\d|100)(?:\s|$)/.test(effective)) fail(`incomplete_mcp_suite:${unit.unit}`);
      if (!roleSteps.some((step) => command(step, `pnpm --dir ${unit.serverDir} ${unit.ownerScript}`) ||
          (directory(step, unit.serverDir) && command(step, `pnpm ${unit.ownerScript}`))))
        fail(`missing_mcp_test_owner:${unit.unit}`);
    }
    return { ...unit, serverTestScript: manifest.scripts.test };
  });
}

/** Shared packages are always tested here. A role's server is tested by its own job if the role is
 * selected, and not at all if the change cannot affect it. */
export function planWorkspaceTests({ inventory, packages, selected = EMPLOYEE_UNITS.map(({ unit }) => unit) }) {
  if (!Array.isArray(inventory) || inventory.length !== EMPLOYEE_UNITS.length || !Array.isArray(packages)) fail('invalid_workspace_inventory');
  const expected = new Map(EMPLOYEE_UNITS.map((unit) => [unit.unit, unit]));
  const units = new Map();
  for (const unit of inventory) {
    const declared = expected.get(unit.unit);
    if (!declared || units.has(unit.unit) || declared.serverDir !== unit.serverDir || declared.serverPackage !== unit.serverPackage ||
        declared.ownsFullSuite !== unit.ownsFullSuite || typeof unit.serverTestScript !== 'string') fail('invalid_workspace_inventory');
    units.set(unit.unit, unit);
  }
  const seenDirs = new Set(), seenNames = new Set();
  for (const item of packages) {
    if (!item || typeof item.dir !== 'string' || !/^[A-Za-z0-9_./-]+$/.test(item.dir) || item.dir.startsWith('/') ||
        item.dir.split('/').includes('..') || typeof item.name !== 'string' || !/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/.test(item.name) ||
        seenDirs.has(item.dir) || seenNames.has(item.name)) fail('invalid_workspace_package');
    seenDirs.add(item.dir); seenNames.add(item.name);
  }
  for (const dir of [...inventory.map((unit) => unit.serverDir), 'sdk', 'contracts', 'connectors'])
    if (!seenDirs.has(dir)) fail(`workspace_unit_missing:${dir}`);
  const run = [], delegated = [], notApplicable = [];
  for (const item of packages) {
    const unit = inventory.find((unit) => unit.serverDir === item.dir);
    if (unit && (item.name !== unit.serverPackage || item.testScript !== unit.serverTestScript)) fail(`workspace_owner_mismatch:${item.dir}`);
    if (unit && !selected.includes(unit.unit)) notApplicable.push({ ...item, reason: 'unaffected-by-this-change' });
    else if (unit?.ownsFullSuite) delegated.push({ ...item, unit: unit.unit });
    else if (item.dir === '.' && item.name === 'shaleyeah') notApplicable.push({ ...item, reason: 'workspace-command-root' });
    else if (item.dir === 'orchestrator' && item.name === '@shaleyeah/orchestrator' && item.testScript === null)
      notApplicable.push({ ...item, reason: 'optional-control-plane-no-declared-test-script' });
    else {
      if (typeof item.testScript !== 'string' || !item.testScript.trim()) fail(`workspace_test_missing:${item.dir}`);
      run.push({ ...item });
    }
  }
  return { run, delegated, notApplicable };
}
