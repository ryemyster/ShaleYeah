import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { validatePlan } from './ci-gates.mjs';
import { loadUnitInventory, EMPLOYEE_UNITS } from './ci-units.mjs';

const positive = (value) => Number.isSafeInteger(value) && value > 0;
const sha256 = (value) => typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value);
const fail = (reason) => { throw new Error(reason); };

/**
 * The attempt whose artifacts belong to this job. "Re-run failed jobs" starts a new attempt and lists the
 * jobs that did not run again with their first times, so an earlier attempt counts only when the artifact
 * was made while exactly this job ran.
 */
function evidenceAttempt({ artifacts, prefix, runId, runAttempt, job }) {
  if (artifacts.some((artifact) => artifact.name === `${prefix}-${runId}-${runAttempt}`)) return runAttempt;
  const [start, end] = [Date.parse(job?.started_at), Date.parse(job?.completed_at)];
  for (let attempt = runAttempt - 1; attempt > 0; attempt--) {
    const made = artifacts.filter((artifact) => artifact.name === `${prefix}-${runId}-${attempt}`)
      .map((artifact) => Date.parse(artifact.created_at));
    if (made.length === 1 && made[0] >= start && made[0] <= end) return attempt;
  }
  return runAttempt;
}

/** Job outcomes and artifact metadata, not a second evaluator or a professional accuracy score. */
export function buildResultMatrix({ plan, inventory, run, jobs, artifacts, repository, runId, runAttempt, codeRevision }) {
  validatePlan(plan);
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(repository) || !positive(runId) || !positive(runAttempt) ||
      codeRevision !== plan.codeRevision || run?.id !== runId || run.run_attempt !== runAttempt ||
      run.path !== '.github/workflows/ci.yml' || run.event !== plan.eventName ||
      run.head_sha !== (plan.eventName === 'pull_request' ? plan.headSha : codeRevision)) fail('result_run_identity_mismatch');
  if (!Array.isArray(inventory) || inventory.length !== EMPLOYEE_UNITS.length ||
      inventory.some((unit, index) => unit.unit !== EMPLOYEE_UNITS[index].unit) ||
      !Array.isArray(jobs) || !Array.isArray(artifacts)) fail('invalid_result_inventory');
  const units = inventory.map((unit) => {
    const selected = plan.units[unit.unit];
    const endToEnd = plan.e2e[unit.unit];
    const matches = jobs.filter((job) => job.name === unit.jobName);
    const job = matches.length === 1 ? matches[0] : null;
    const problems = [];
    if (!job) problems.push(matches.length ? 'duplicate_job' : 'missing_job');
    else if (!positive(job.id) || job.run_id !== runId || job.run_attempt !== runAttempt || job.head_sha !== run.head_sha ||
        job.status !== 'completed') problems.push('invalid_job_identity_or_incomplete');
    else if (job.conclusion !== 'success' && !(job.conclusion === 'skipped' && !selected))
      problems.push(`job_${job.conclusion ?? 'unknown'}`);
    const evidence = [];
    // The extraction artifact comes from the end-to-end part only.
    const expected = unit.artifactPrefixes.filter((prefix) => selected && (endToEnd || prefix !== 'reference-extraction'));
    for (const prefix of expected) {
      const attempt = evidenceAttempt({ artifacts, prefix, runId, runAttempt, job });
      const name = `${prefix}-${runId}-${attempt}`;
      const found = artifacts.filter((artifact) => artifact.name === name);
      const artifact = found.length === 1 ? found[0] : null;
      if (!artifact || !positive(artifact.id) || artifact.expired !== false || !positive(artifact.size_in_bytes) ||
          !sha256(artifact.digest) || artifact.workflow_run?.id !== runId || artifact.workflow_run.head_sha !== run.head_sha)
        problems.push(`missing_or_invalid_artifact:${name}`);
      else evidence.push({ id: artifact.id, name, attempt, digest: artifact.digest, sizeBytes: artifact.size_in_bytes,
        url: `https://github.com/${repository}/actions/runs/${runId}/artifacts/${artifact.id}` });
    }
    return { unit: unit.unit, roleId: unit.roleId, selected, endToEnd,
      status: problems.length ? 'qualification-failed' : endToEnd ? 'qualification-passed' : selected ? 'checks-passed' : 'unaffected',
      freshQualification: endToEnd && !problems.length, problems,
      job: job ? { id: job.id, name: job.name, status: job.status, conclusion: job.conclusion,
        url: `https://github.com/${repository}/actions/runs/${runId}/job/${job.id}` } : null,
      profilePath: unit.profilePath, profileRef: unit.profileRef, profileSha256: unit.profileSha256,
      agentLockPath: `${unit.agentDir}/uv.lock`, agentLockSha256: unit.agentLockSha256, artifacts: evidence };
  });
  return { kind: 'shaleyeah.ci-results/v1', repository, runId, runAttempt, eventName: plan.eventName, testedRun: plan.testedRun,
    sourceRevision: run.head_sha, codeRevision, passed: units.every((unit) => !unit.problems.length),
    professionalAcceptanceEstablishedByThisRun: false,
    separateAcceptance: { status: 'pending-separate-evidence', issue: 694,
      scopes: ['live provider and operator data', 'expert correctness and materiality', 'named human MVP acceptance'] },
    limits: ['Required offline/configured job outcomes and artifact metadata only.',
      'Artifact digests are reported by GitHub; archive bytes are not downloaded or recomputed here.',
      'Fixture qualification does not establish expert, live-provider or human acceptance.',
      'Roles that are unaffected, or ran only their quick checks, have no fresh qualification claim from this run.'], units };
}

/** Read the current attempt, including pagination. API failures are never converted into passing outcomes. */
export function collectRunEvidence({ repository, runId, runAttempt, execute = execFileSync }) {
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(repository) || !positive(runId) || !positive(runAttempt)) fail('invalid_run_request');
  const get = (suffix, paginated = false) => JSON.parse(execute('gh', ['api', '--method', 'GET',
    `repos/${repository}/actions/runs/${runId}${suffix}`, ...(paginated ? ['--paginate', '--slurp'] : [])],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 }));
  const run = get(`/attempts/${runAttempt}`);
  const pages = (suffix, field) => {
    const value = get(suffix, true);
    if (!Array.isArray(value) || !value.length || value.some((page) => !Array.isArray(page[field]))) fail('invalid_actions_response');
    return value.flatMap((page) => page[field]);
  };
  return { run, jobs: pages(`/attempts/${runAttempt}/jobs?per_page=100`, 'jobs'),
    artifacts: pages('/artifacts?per_page=100', 'artifacts') };
}

export function renderResultSummary(report) {
  return ['## Fourteen-role CI results', '', `Tested revision: \`${report.codeRevision}\`. Run ${report.runId}, attempt ${report.runAttempt}.`, '',
    ...(report.testedRun ? [`These files already passed in run ${report.testedRun}, so no role ran again.`, ''] : []),
    '| Role | Selected | Outcome | Actual job | Profile | Agent lock SHA-256 |', '| --- | --- | --- | --- | --- | --- |',
    ...report.units.map((unit) => `| ${unit.roleId ?? unit.unit} | ${unit.selected === null ? 'unknown' : unit.endToEnd ? 'end to end' : unit.selected ? 'quick checks' : 'no'} | ${unit.status} | ${unit.job ? `[${unit.job.conclusion}](${unit.job.url})` : 'unavailable'} | ${unit.profileRef ? `${unit.profileRef.id}@${unit.profileRef.version}` : 'unavailable'} | ${unit.agentLockSha256 ?? 'unavailable'} |`), '',
    ...(report.limits ?? []).map((limit) => `- ${limit}`), '', 'Full artifact links, digests and failure reasons are in the attached JSON report.', ''].join('\n');
}

export function runResults({ argv = process.argv.slice(2), env = process.env, repoRoot = process.cwd(),
  collect = collectRunEvidence, write = console.log } = {}) {
  const { values } = parseArgs({ args: argv, options: { output: { type: 'string' } } });
  if (!values.output) fail('missing_result_output');
  const identity = { repository: env.GITHUB_REPOSITORY, runId: Number(env.GITHUB_RUN_ID),
    runAttempt: Number(env.GITHUB_RUN_ATTEMPT), codeRevision: env.GITHUB_SHA };
  let report, plan;
  try {
    plan = validatePlan(JSON.parse(env.CI_PLAN_JSON));
    const actual = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8', stdio: 'pipe' }).trim();
    if (actual !== identity.codeRevision) fail('result_checkout_revision_mismatch');
    report = buildResultMatrix({ ...identity, plan, inventory: loadUnitInventory(repoRoot), ...collect(identity) });
  } catch {
    // Avoid leaking credential-bearing subprocess error text into artifacts or logs.
    report = { kind: 'shaleyeah.ci-results/v1', ...identity, passed: false,
      professionalAcceptanceEstablishedByThisRun: false, infrastructureStatus: 'evidence-unavailable-or-invalid',
      units: EMPLOYEE_UNITS.map((unit) => ({ unit: unit.unit, roleId: unit.roleId, selected: plan?.units[unit.unit] ?? null,
        status: 'infrastructure-unavailable', freshQualification: false, job: null })),
      limits: ['Current revision, plan or Actions evidence could not be verified. No role is reported as qualified.'] };
  }
  mkdirSync(path.dirname(values.output), { recursive: true });
  writeFileSync(values.output, `${JSON.stringify(report, null, 2)}\n`);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, renderResultSummary(report));
  write(`Fourteen-role result matrix: ${report.passed ? 'passed' : 'failed'} (${values.output})`);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { if (!runResults().passed) process.exitCode = 1; }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
