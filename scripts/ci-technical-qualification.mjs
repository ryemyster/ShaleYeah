import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { validatePlan } from './ci-gates.mjs';
import { buildResultMatrix, collectRunEvidence } from './ci-results.mjs';
import { EMPLOYEE_UNITS, loadUnitInventory } from './ci-units.mjs';
import { validateInstalledCatalog } from './qualification-installed-http.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const specification = JSON.parse(readFileSync(path.join(root, 'contracts/fixtures/composition-conformance.json')));
const mandatory = ['C1', 'C2', 'C3', 'C4', 'C5'];
const scenarios = specification.adapterScenarios.filter((row) => row.compositions.some((id) => mandatory.includes(id)));
const controls = ['authenticated-discovery', 'anonymous-denied', 'native-work', 'exact-review', 'restart-resume', 'source-revocation'];
const digest = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const identity = (value, input, row) => value?.codeRevision === input.codeRevision &&
  value.runId === input.runId && value.runAttempt === row.artifacts[0]?.attempt &&
  value.qualification === 'fixture' && value.professionalAcceptance === false;
const unique = (rows, key) => Array.isArray(rows) && new Set(rows.map((row) => row?.[key])).size === rows.length;

/** Admit execution receipts, without rerunning or replacing the owning job-quality evaluators. */
export function buildTechnicalQualification(input) {
  const matrix = buildResultMatrix(input);
  const evidence = Array.isArray(input.modeEvidence) ? input.modeEvidence : [];
  const problems = [];
  if (!unique(evidence, 'unit') || evidence.some((row) => !input.inventory.some((unit) => unit.unit === row?.unit)))
    problems.push('invalid_mode_inventory');
  const units = matrix.units.map((row) => {
    if (!row.endToEnd) return { ...row, installedHttp: { status: row.selected ? 'not-run' : 'unaffected', problems: [] } };
    const reports = evidence.filter((report) => report?.unit === row.unit);
    const report = reports.length === 1 ? reports[0] : null;
    const failures = [];
    let catalog;
    try { catalog = validateInstalledCatalog(report ?? {}); }
    catch { failures.push('missing_catalog_or_utility_policy_evidence'); }
    if (!report || report.kind !== 'shaleyeah.installed-http/v1' || !identity(report, input, row) || report.status !== 'passed')
      failures.push('missing_failed_or_foreign_execution');
    if (report?.profileSha256 !== row.profileSha256 || report?.agentLockSha256 !== row.agentLockSha256)
      failures.push('profile_or_lock_mismatch');
    if (report?.transport?.mode !== 'http' || report.transport.protocol !== '2026-07-28' || report.transport.mocked !== false)
      failures.push('unqualified_http_transport');
    if (!Number.isSafeInteger(report?.wireAdditionalSuccesses) || report.wireAdditionalSuccesses <= 0)
      failures.push('native_http_execution_not_observed');
    if (!['toolArchiveSha256', 'employeeWheelSha256', 'productionLockSha256'].every((key) => digest(report?.installation?.[key])))
      failures.push('missing_installed_artifact_identity');
    if (!Array.isArray(report?.providers) || report.providers.length !== 2 ||
        !['gemini', 'anthropic'].every((provider) => report.providers.includes(provider))) failures.push('missing_provider_execution');
    if (!unique(report?.controls, 'id') || controls.some((id) =>
      report.controls.filter((control) => control.id === id && control.status === 'passed').length !== 1))
      failures.push('missing_or_failed_http_control');
    if (failures.length) problems.push(`installed_http_failed:${row.unit}`);
    return { ...row, freshQualification: row.freshQualification && !failures.length,
      installedHttp: { status: failures.length ? 'failed' : 'passed', problems: failures,
        ...catalog,
        ...(report ? { transport: report.transport, installation: report.installation, wireAdditionalSuccesses: report.wireAdditionalSuccesses,
          providers: report.providers, controls: report.controls } : {}) } };
  });
  const compositionRequired = input.plan.e2e.geologist;
  const composition = input.compositionEvidence;
  const geologist = matrix.units.find((row) => row.unit === 'geologist');
  const compositionProblems = [];
  if (compositionRequired) {
    if (!composition || composition.kind !== 'shaleyeah.compositions/v1' || composition.status !== 'passed' || !identity(composition, input, geologist) ||
        !unique(composition.scenarios, 'id') || composition.scenarios.length !== scenarios.length ||
        composition.scenarios.some((row) => !scenarios.some((expected) => expected.id === row.id)))
      compositionProblems.push('missing_or_foreign_composition_execution');
    for (const expected of scenarios) {
      const actual = composition?.scenarios?.filter((row) => row.id === expected.id) ?? [];
      const result = actual.length === 1 ? actual[0] : null;
      const ids = expected.compositions.filter((id) => mandatory.includes(id));
      if (result?.status !== 'passed' || !Array.isArray(result.compositions) ||
          result.compositions.length !== ids.length || !ids.every((id) => result.compositions.includes(id)) ||
          !Array.isArray(result.evidence) || !result.evidence.length || result.evidence.some((item) =>
            !digest(item.sha256) || typeof item.test !== 'string' || !item.test.trim() ||
            typeof item.file !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_./-]*$/.test(item.file) ||
            item.file.split('/').some((part) => ['.', '..', ''].includes(part))))
        compositionProblems.push(`missing_or_failed_adapter_scenario:${expected.id}`);
    }
  }
  problems.push(...compositionProblems);
  const passed = matrix.passed && !problems.length;
  return { ...matrix, kind: 'shaleyeah.technical-qualification/v1', passed,
    fullQualification: passed && units.every((row) => row.selected && row.freshQualification) && compositionRequired,
    problems, units, compositions: { status: !compositionRequired ? 'unaffected' : compositionProblems.length ? 'failed' : 'passed',
      required: mandatory, scenarios: compositionRequired ? composition?.scenarios ?? [] : [], problems: compositionProblems },
    limits: [...matrix.limits, 'Installed HTTP receipts must bind actual native, review, restart and source-revocation execution.',
      'Only a full fourteen-role candidate with all applicable composition scenarios establishes technical qualification.',
      'Named external products, paid-provider execution, deployment and human professional acceptance need separate evidence.'] };
}

export function renderQualification(report) {
  return ['# Standalone technical qualification', '', `Tested revision: \`${report.codeRevision ?? 'unavailable'}\`.`,
    `Run ${report.runId ?? 'unavailable'}, attempt ${report.runAttempt ?? 'unavailable'}.`, '',
    `Selected checks: **${report.passed ? 'passed' : 'failed'}**. Full candidate: **${report.fullQualification ? 'qualified' : 'not established'}**.`, '',
    '| Role | Fresh qualification | Installed HTTP |', '| --- | --- | --- |',
    ...report.units.map((row) => `| ${row.roleId ?? row.unit} | ${row.freshQualification ? 'yes' : 'no'} | ${row.installedHttp?.status ?? 'unavailable'} |`), '',
    `Mandatory compositions: ${report.compositions?.status ?? 'unavailable'}.`, '',
    ...(report.limits ?? []).map((limit) => `- ${limit}`), ''].join('\n');
}

/** Mixed workspace/runner-temp uploads retain parent directories. Never guess a prefix or accept duplicates. */
export function readExecutionReport(directory, basename) {
  if (!/^[a-z][a-z0-9-]*\.json$/.test(basename)) throw new Error('invalid_execution_report_name');
  const matches = [];
  let entries = 0;
  function visit(folder, depth) {
    if (depth > 16) throw new Error('artifact_directory_limit');
    for (const item of readdirSync(folder, { withFileTypes: true })) {
      if (++entries > 10000 || item.isSymbolicLink()) throw new Error('unsafe_artifact_layout');
      const file = path.join(folder, item.name);
      if (item.isDirectory()) visit(file, depth + 1);
      else if (item.name === basename && item.isFile()) matches.push(file);
    }
  }
  visit(directory, 0);
  if (matches.length !== 1) throw new Error('missing_or_duplicate_execution_report');
  return JSON.parse(readFileSync(matches[0], 'utf8'));
}

/** Download only the exact selected artifact names from this Actions run. */
export function collectQualificationEvidence(input, { execute = execFileSync } = {}) {
  const actual = collectRunEvidence({ ...input, execute });
  const matrix = buildResultMatrix({ ...input, ...actual });
  if (!matrix.passed) return { ...actual, modeEvidence: [] };
  const directory = mkdtempSync(path.join(tmpdir(), 'standalone-qualification-'));
  try {
    const modeEvidence = [];
    let compositionEvidence;
    for (const unit of input.inventory.filter((unit) => input.plan.e2e[unit.unit])) {
      const { artifacts } = matrix.units.find((row) => row.unit === unit.unit);
      for (const prefix of unit.artifactPrefixes) {
        const destination = path.join(directory, prefix);
        execute('gh', ['run', 'download', String(input.runId), '--repo', input.repository,
          '--name', artifacts.find(({ name }) => name.startsWith(`${prefix}-`)).name, '--dir', destination],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1024 * 1024 });
        const read = (name) => readExecutionReport(destination, name);
        // The reference has separate native and extraction artifacts; mode receipts
        // belong to extraction, whereas other units publish one owning artifact.
        if (prefix !== 'reference-qualification') modeEvidence.push(read(`${unit.unit}-installed-http.json`));
        if (prefix === 'reference-extraction') compositionEvidence = read('composition-qualification.json');
      }
    }
    return { ...actual, modeEvidence, compositionEvidence };
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

export async function runQualification({ argv = process.argv.slice(2), env = process.env, repoRoot = process.cwd(),
  collect = collectQualificationEvidence, write = console.log } = {}) {
  const { values } = parseArgs({ args: argv, options: { output: { type: 'string' } } });
  if (!values.output) throw new Error('missing_qualification_output');
  const request = { repository: env.GITHUB_REPOSITORY, runId: Number(env.GITHUB_RUN_ID),
    runAttempt: Number(env.GITHUB_RUN_ATTEMPT), codeRevision: env.GITHUB_SHA };
  let report;
  try {
    const plan = validatePlan(JSON.parse(env.CI_PLAN_JSON));
    if (execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8', stdio: 'pipe' }).trim() !== request.codeRevision)
      throw new Error('qualification_checkout_mismatch');
    const input = { ...request, plan, inventory: loadUnitInventory(repoRoot) };
    report = buildTechnicalQualification({ ...input, ...await collect(input) });
  } catch {
    report = { kind: 'shaleyeah.technical-qualification/v1', ...request, passed: false, fullQualification: false,
      professionalAcceptanceEstablishedByThisRun: false, infrastructureStatus: 'evidence-unavailable-or-invalid',
      units: EMPLOYEE_UNITS.map(({ unit, roleId }) => ({ unit, roleId, freshQualification: false })),
      limits: ['Current checkout, run, artifact or execution receipts could not be verified. Technical qualification is not established.'] };
  }
  mkdirSync(path.dirname(values.output), { recursive: true });
  const markdown = renderQualification(report);
  writeFileSync(values.output, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(`${values.output}.md`, markdown);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, markdown);
  write(`Standalone technical qualification: ${report.fullQualification ? 'full' : report.passed ? 'selected-only' : 'failed'}`);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { if (!(await runQualification()).passed) process.exitCode = 1; }
  catch { console.error('Technical qualification could not be verified.'); process.exitCode = 1; }
}
