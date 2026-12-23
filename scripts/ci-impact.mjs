import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { EMPLOYEE_UNITS } from './ci-units.mjs';

export const UNIT_NAMES = Object.freeze(EMPLOYEE_UNITS.map(({ unit }) => unit));
export const PLAN_KIND = 'shaleyeah.ci-impact/v3';
export const isRevision = (value) => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const isRun = (value) => Number.isSafeInteger(value) && value > 0;

/** The pair that proves shared code end to end, so that the other thirteen need not. */
const REFERENCE = 'geologist';
const agentOwners = Object.fromEntries(EMPLOYEE_UNITS.map((unit) => [path.basename(unit.agentDir), unit.unit]));
const serverOwners = Object.fromEntries(EMPLOYEE_UNITS.map((unit) => [path.basename(unit.serverDir), unit.unit]));
/** Who uses each shared package. `ci-impact.test.mjs` compares this with the packages' own manifests. */
export const SHARED_PACKAGES = Object.freeze({
  sdk: UNIT_NAMES,
  contracts: UNIT_NAMES,
  evaluations: UNIT_NAMES,
  connectors: UNIT_NAMES.filter((unit) => !['reporter', 'qa'].includes(unit)),
});
/** The map, table and log readers are in a shared package, but only Geowiz installs them. */
const GEOLOGY = /^connectors\/(?:src|tests)\/(?:geology|fixtures\/geology|support\/geology)/;
/** These decide what is tested at all, so a change to them tests everything. */
const pipeline = [/^\.github\/actions\//, /^\.github\/workflows\/(?:ci|reference-qualification)\.yml$/, /^scripts\/ci-[a-z-]+\.mjs$/, /^\.nvmrc$/];
const workspaceOnly = [/^\.github\//, /^scripts\/(?:tests|git-hooks)\//, /^scripts\/[a-z-]+\.(?:mjs|md|sh)$/, /^\.agents\//];
const workspaceSettings = new Set(['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'turbo.json',
  'tsconfig.json', 'tsconfig.base.json', '.jscpd.json']);
const own = (map, key) => typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : undefined;

function validPath(value) {
  return typeof value === 'string' && value.length > 0 && !value.startsWith('/') &&
    !/[\x00-\x1f\x7f\\]/.test(value) && !value.split('/').some((part) => part === '.' || part === '..');
}

/** Tests and documents of a package cannot change what is installed or shipped. Skills are Markdown
 * that runs, and the extraction tests and fixtures are themselves the end-to-end run. */
function isQuiet(inside) {
  if (inside.startsWith('app/') || /^tests\/(?:extraction|fixtures)\//.test(inside)) return false;
  return inside.startsWith('tests/') || inside.startsWith('docs/') || /(?:^|\/)[A-Z_]+\.md$/.test(inside);
}

/** What one changed file needs: whose quick checks, and whose end-to-end run. Null means everything. */
function needsOf(file) {
  if (!validPath(file)) return { full: 'invalid_path' };
  if (pipeline.some((rule) => rule.test(file))) return { full: 'pipeline' };
  const [, root, name, inside = ''] = /^([^/]+)\/([^/]+)(?:\/(.*))?$/.exec(file) ?? [];
  if (root === 'agents' || root === 'servers') {
    const owner = own(root === 'agents' ? agentOwners : serverOwners, name);
    if (!owner || !inside) return { full: 'unknown_path' };
    // An employee and its server concern nobody else.
    return { reason: `unit:${owner}`, checks: [owner], e2e: isQuiet(inside) ? [] : [owner] };
  }
  if (GEOLOGY.test(file)) return { reason: 'geology_readers', checks: [REFERENCE], e2e: file.includes('/tests/') ? [] : [REFERENCE] };
  const users = own(SHARED_PACKAGES, root);
  if (users) {
    const within = file.slice(root.length + 1).replace(/^(?:employee|python)\//, '');
    if (isQuiet(within)) return { reason: `shared_tests:${root}`, checks: [REFERENCE], e2e: [] };
    return { reason: `shared:${root}`, checks: users, e2e: [REFERENCE] };
  }
  if (workspaceSettings.has(file)) return { reason: 'workspace_settings', checks: UNIT_NAMES, e2e: [REFERENCE] };
  if (/^scripts\/qualif/.test(file)) return { reason: 'reference_scripts', checks: [REFERENCE], e2e: [REFERENCE] };
  if (workspaceOnly.some((rule) => rule.test(file))) return { reason: 'workspace_only', checks: [], e2e: [] };
  if (/^(?:docs\/.+|[A-Za-z_]+)\.md$/.test(file)) return { reason: 'documentation', checks: [], e2e: [] };
  return { full: 'unknown_path' };
}

const selection = (selected) => Object.fromEntries(UNIT_NAMES.map((unit) => [unit, selected.has(unit)]));

/**
 * Which roles run their quick checks (`units`), and which of those also run end to end (`e2e`):
 * packages installed outside the checkout, and containers. Whatever is unclear runs everything.
 */
export function selectImpact({ eventName, baseRef, baseSha, headSha, codeRevision, changedPaths, testedRun = null }) {
  if (!isRevision(codeRevision)) throw new Error('invalid_code_revision');
  const known = ['pull_request', 'push', 'workflow_dispatch'].includes(eventName);
  const files = Array.isArray(changedPaths) ? [...new Set(changedPaths)] : [];
  const identity = { kind: PLAN_KIND, eventName: known ? eventName : 'unknown', codeRevision,
    baseSha: isRevision(baseSha) ? baseSha : null, headSha: isRevision(headSha) ? headSha : null };
  const planned = (full, checks, e2e, reasons, run = null) => ({ ...identity, full, units: selection(checks), e2e: selection(e2e),
    testedRun: run, changedPathCount: files.length, reasons: [...reasons].sort() });
  if (isRun(testedRun) && ['pull_request', 'push'].includes(eventName))
    return planned(false, new Set(), new Set(), ['tested_before'], testedRun);

  const everything = new Set();
  if (eventName !== 'pull_request') everything.add('full_event');
  else if (baseRef !== undefined && baseRef !== 'develop') everything.add('release_target');
  if (!identity.baseSha || !identity.headSha || !files.length) everything.add('unavailable_comparison');
  const checks = new Set(), e2e = new Set(), reasons = new Set();
  for (const file of files) {
    const needs = needsOf(file);
    if (needs.full) everything.add(needs.full);
    else {
      reasons.add(needs.reason);
      for (const unit of needs.checks) checks.add(unit);
      for (const unit of needs.e2e) e2e.add(unit);
    }
  }
  if (!everything.size) return planned(false, checks, e2e, reasons);
  const all = new Set(UNIT_NAMES);
  return planned(true, all, all, [...reasons, ...everything]);
}

/** The reusable workflow's `e2e` input: `all`, or the unit names between commas. */
export const e2eInput = (plan) => plan.full ? 'all' : `,${UNIT_NAMES.filter((unit) => plan.e2e[unit]).join(',')},`;

/**
 * The passed CI run of a pull request that already tested exactly these files, or null.
 *
 * After a merge, the pushed commit must have the same Git tree as the pull request's head. For a pull
 * request whose description was edited, head and base must both be unchanged. The newest other run has
 * to be the one that passed. Any doubt or API problem means null, and everything runs.
 */
export function findTestedRun({ repoRoot, env, event, execute = execFileSync }) {
  const { GITHUB_REPOSITORY: repository, GITHUB_SHA: sha, GITHUB_EVENT_NAME: eventName, GITHUB_RUN_ID: runId } = env;
  const get = (suffix) => JSON.parse(execute('gh', ['api', '--method', 'GET', `repos/${repository}/${suffix}`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 }));
  const newestRun = (head) => get(`actions/workflows/ci.yml/runs?event=pull_request&head_sha=${head}&per_page=50`)
    .workflow_runs.filter((run) => String(run.id) !== String(runId)).sort((a, b) => b.id - a.id)[0];
  const passed = (run) => run?.status === 'completed' && run.conclusion === 'success' && isRun(run.id);
  try {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '') || !isRevision(sha)) return null;
    if (eventName === 'push') {
      const merged = get(`commits/${sha}/pulls`).filter((pull) => pull.merge_commit_sha === sha && pull.merged_at);
      if (merged.length !== 1 || !isRevision(merged[0].head?.sha)) return null;
      const tree = execute('git', ['rev-parse', `${sha}^{tree}`], { cwd: repoRoot, encoding: 'utf8', stdio: 'pipe' }).trim();
      if (get(`git/commits/${merged[0].head.sha}`).tree?.sha !== tree) return null;
      const run = newestRun(merged[0].head.sha);
      return passed(run) ? run.id : null;
    }
    if (eventName !== 'pull_request' || event?.action !== 'edited') return null;
    const { base, head } = event.pull_request ?? {};
    if (!isRevision(base?.sha) || !isRevision(head?.sha)) return null;
    const run = newestRun(head.sha);
    return passed(run) && run.pull_requests?.some((pull) => pull.base?.sha === base.sha) ? run.id : null;
  } catch { return null; }
}

export function inspectImpact({ repoRoot, eventName, baseRef, baseSha, headSha, codeRevision, testedRun }) {
  const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: 'pipe' }).trim();
  const actual = git('rev-parse', 'HEAD');
  if (!isRevision(actual) || actual !== codeRevision) throw new Error('checkout_revision_mismatch');
  const args = { eventName, baseRef, baseSha, headSha, codeRevision, testedRun };
  if (testedRun || eventName !== 'pull_request' || !isRevision(baseSha) || !isRevision(headSha)) return selectImpact(args);
  let changedPaths;
  try {
    // A stale/divergent base uses full verification; it cannot produce a narrow plan.
    git('merge-base', '--is-ancestor', baseSha, headSha);
    git('merge-base', '--is-ancestor', headSha, codeRevision);
    const raw = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', baseSha, headSha, '--'],
      { cwd: repoRoot, encoding: 'utf8', stdio: 'pipe', maxBuffer: 32 * 1024 * 1024 });
    if (raw && !raw.endsWith('\0')) return selectImpact(args);
    changedPaths = raw ? raw.slice(0, -1).split('\0') : [];
  } catch { return selectImpact(args); }
  return selectImpact({ ...args, changedPaths });
}

export function inspectEnvironmentImpact({ repoRoot = process.cwd(), env = process.env, execute = execFileSync } = {}) {
  let event = {};
  try { event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')); } catch { /* Full fallback for unavailable event input. */ }
  const codeRevision = env.GITHUB_SHA ?? execFileSync('git', ['rev-parse', 'HEAD'],
    { cwd: repoRoot, encoding: 'utf8', stdio: 'pipe' }).trim();
  return inspectImpact({ repoRoot, eventName: env.GITHUB_EVENT_NAME, testedRun: findTestedRun({ repoRoot, env, event, execute }),
    baseRef: event?.pull_request?.base?.ref, baseSha: event?.pull_request?.base?.sha, headSha: event?.pull_request?.head?.sha, codeRevision });
}

export function runImpact({ argv = process.argv.slice(2), env = process.env,
  write = (text) => console.log(text) } = {}) {
  const { values } = parseArgs({ args: argv, options: { repo: { type: 'string' }, output: { type: 'string' } } });
  if (!values.output) throw new Error('missing_plan_output');
  const plan = inspectEnvironmentImpact({ repoRoot: values.repo ?? process.cwd(), env });
  mkdirSync(path.dirname(values.output), { recursive: true });
  writeFileSync(values.output, `${JSON.stringify(plan, null, 2)}\n`);
  if (env.GITHUB_OUTPUT) {
    const outputs = { plan: JSON.stringify(plan), e2e: e2eInput(plan),
      ...Object.fromEntries(UNIT_NAMES.map((unit) => [unit, String(plan.units[unit])])) };
    appendFileSync(env.GITHUB_OUTPUT, `${Object.entries(outputs).map(([key, value]) => `${key}=${value}`).join('\n')}\n`);
  }
  write(JSON.stringify(plan));
  return plan;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { runImpact(); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
