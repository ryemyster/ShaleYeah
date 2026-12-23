import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const definitions = [
  ['geologist', 'geologist', 'geologist', 'geowiz', 'reference', 'Geologist and Geowiz qualification', ['reference-qualification', 'reference-extraction']],
  ['reporter', 'reporter', 'reporter-agent', 'reporter', 'reporter', 'Reporter employee and tool qualification', ['reporter-qualification']],
  ['economist', 'economist', 'economist', 'econobot', 'economist', 'Economist employee and Econobot qualification', ['economist-qualification']],
  ['qa', 'quality-assurance', 'quality-assurance', 'qa-server', 'qa-observed-qualification', 'QA observed result qualification', ['qa-observed-qualification']],
  ['reservoir', 'reservoir-engineer', 'reservoir-engineer', 'curve-smith', 'reservoir', 'Reservoir Engineer employee and Curve-smith qualification', ['reservoir-qualification']],
  ['risk', 'risk-analyst', 'risk-analyst', 'risk-analysis', 'risk', 'Risk Analyst employee and Risk Analysis qualification', ['risk-qualification']],
  ['legal', 'legal-analyst', 'legal-analyst', 'legal', 'legal', 'Legal Analyst employee and Legal MCP qualification', ['legal-qualification']],
  ['market', 'market-analyst', 'market-analyst', 'market', 'market', 'Market Analyst employee and Market MCP qualification', ['market-qualification']],
  ['title', 'title-analyst', 'title-analyst', 'title', 'title', 'Title Analyst employee and Title MCP qualification', ['title-qualification']],
  ['drilling', 'drilling-engineer', 'drilling-engineer', 'drilling', 'drilling', 'Drilling Engineer employee and Drilling MCP qualification', ['drilling-qualification']],
  ['development', 'development-planner', 'development-planner', 'development', 'development', 'Development Planner employee and Development MCP qualification', ['development-qualification']],
  ['research', 'research-analyst', 'research-analyst', 'research', 'research', 'Research Analyst employee and Research MCP qualification', ['research-qualification']],
  ['infrastructure', 'infrastructure-planner', 'infrastructure-planner', 'infrastructure', 'infrastructure', 'Infrastructure Planner employee and Infrastructure MCP qualification', ['infrastructure-qualification']],
  ['investment', 'investment-chair', 'investment-chair', 'decision', 'investment', 'Investment Chair employee and Decision MCP qualification', ['investment-qualification']],
];

export const EMPLOYEE_UNITS = Object.freeze(definitions.map(([unit, roleId, agent, server, job, label, artifactPrefixes]) => Object.freeze({
  unit, roleId, agentDir: `agents/${agent}`, serverDir: `servers/${server}`, job,
  workflow: unit === 'qa' ? '.github/workflows/ci.yml' : '.github/workflows/reference-qualification.yml',
  jobName: unit === 'qa' ? label : `reference-qualification / ${label}`,
  artifactPrefixes: Object.freeze(artifactPrefixes),
  shapeGuard: `agents/${agent}/tests/${['reporter', 'economist', 'qa'].includes(unit) ? 'test_package_shape.py' : 'test_adk_project_shape.py'}`,
  serverPackage: `@shaleyeah/server-${unit === 'qa' ? 'qa' : server}`,
  ownerScript: ['reporter', 'qa'].includes(unit) ? 'test:coverage' : 'test',
  ownsFullSuite: unit !== 'geologist',
})));

const token = (value) => typeof value === 'string' && /^[A-Za-z0-9_.:/-]{1,128}$/.test(value);
const digest = (value) => createHash('sha256').update(value).digest('hex');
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
    const profilePath = `${unit.agentDir}/tests/eval/performance_profile.json`;
    const profileBytes = read(repoRoot, profilePath);
    const profile = json(profileBytes, `invalid_unit_profile:${unit.unit}`);
    if (!profile || profile.roleId !== unit.roleId || !token(profile.profileRef?.id) || !token(profile.profileRef?.version))
      fail(`invalid_unit_profile:${unit.unit}`);
    const lock = read(repoRoot, `${unit.agentDir}/uv.lock`);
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
    return { ...unit, profilePath, profileRef: { ...profile.profileRef }, profileSha256: digest(profileBytes),
      agentLockSha256: digest(lock), serverTestScript: manifest.scripts.test };
  });
}

/** Shared packages are always tested here. A role's server is tested by its own job if the role is
 * selected, and not at all if the change cannot affect it. */
export function planWorkspaceTests({ inventory, packages,
  selectedUnits = Object.fromEntries(EMPLOYEE_UNITS.map(({ unit }) => [unit, true])) }) {
  if (!Array.isArray(inventory) || inventory.length !== EMPLOYEE_UNITS.length || !Array.isArray(packages)) fail('invalid_workspace_inventory');
  if (!selectedUnits || Object.keys(selectedUnits).length !== EMPLOYEE_UNITS.length ||
      EMPLOYEE_UNITS.some(({ unit }) => typeof selectedUnits[unit] !== 'boolean')) fail('invalid_workspace_selection');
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
    if (unit && !selectedUnits[unit.unit]) notApplicable.push({ ...item, reason: 'unaffected-by-this-change' });
    else if (unit?.ownsFullSuite) delegated.push({ ...item, unit: unit.unit, jobName: unit.jobName });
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
