import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { EMPLOYEE_UNITS } from './ci-units.mjs';

export const UNIT_NAMES = Object.freeze(EMPLOYEE_UNITS.map(({ unit }) => unit));
const isRevision = (value) => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const isRun = (value) => Number.isSafeInteger(value) && value > 0;

/**
 * The roles that also run end to end when their code changes: installed outside the checkout, and in containers.
 * Add a role when its milestone starts. Until then it runs end to end every week and before a release.
 */
export const END_TO_END_ON_CHANGE = Object.freeze(['geologist']);
/** The pair that proves shared code end to end, so that the others need not. */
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
/** These decide what is tested at all, so a change to them checks every role. */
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
  return inside.startsWith('tests/') || inside.startsWith('docs/') || inside === '.env.example' || /(?:^|\/)[A-Z_]+\.md$/.test(inside);
}

/** What one changed file needs: whose quick checks, and whose end-to-end run. `broad` means every role's checks. */
function needsOf(file) {
  if (!validPath(file)) return { broad: 'invalid_path' };
  if (pipeline.some((rule) => rule.test(file))) return { broad: 'pipeline' };
  const [, root, name, inside = ''] = /^([^/]+)\/([^/]+)(?:\/(.*))?$/.exec(file) ?? [];
  if (root === 'agents' || root === 'servers') {
    const owner = own(root === 'agents' ? agentOwners : serverOwners, name);
    if (!owner || !inside) return { broad: 'unknown_path' };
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
  return { broad: 'unknown_path' };
}

/**
 * Which roles run their quick checks, and which of those also run end to end.
 *
 * Only a pull request to develop, or a push there, can run less than everything. If it is unclear what a
 * change affects, every role runs its checks.
 */
export function selectImpact({ eventName, branch, baseSha, headSha, changedPaths, testedRun = null }) {
  const files = Array.isArray(changedPaths) ? [...new Set(changedPaths)] : [];
  const checks = new Set(), e2e = new Set(), reasons = new Set();
  const add = (reason, units, endToEnd) => {
    reasons.add(reason);
    for (const unit of units) checks.add(unit);
    for (const unit of endToEnd) e2e.add(unit);
  };
  if (isRun(testedRun)) reasons.add('tested_before');
  else if (!['pull_request', 'push'].includes(eventName) || branch !== 'develop') add('release', UNIT_NAMES, UNIT_NAMES);
  else if (eventName === 'push') add('push', UNIT_NAMES, END_TO_END_ON_CHANGE);
  else {
    if (!isRevision(baseSha) || !isRevision(headSha) || !files.length) add('no_comparison', UNIT_NAMES, END_TO_END_ON_CHANGE);
    for (const file of files) {
      const needs = needsOf(file);
      if (needs.broad) add(needs.broad, UNIT_NAMES, END_TO_END_ON_CHANGE);
      else add(needs.reason, needs.checks, needs.e2e.filter((unit) => END_TO_END_ON_CHANGE.includes(unit)));
    }
  }
  const inOrder = (units) => UNIT_NAMES.filter((unit) => units.has(unit));
  return { checks: inOrder(checks), e2e: inOrder(e2e), reasons: [...reasons].sort(), testedRun };
}

/** A workflow asks `contains(list, ',legal,')`, so every name stands between commas. */
export const roleList = (units) => `,${units.join(',')},`;
/** The names in such a list. Without a list, every role. */
export function rolesIn(list) {
  if (!list) return UNIT_NAMES;
  const names = list.split(',').filter(Boolean);
  if (!list.startsWith(',') || !list.endsWith(',') || names.some((name) => !UNIT_NAMES.includes(name))) throw new Error('invalid_role_list');
  return names;
}

/**
 * The passed CI run of a pull request that already tested exactly these files, or null.
 *
 * After a merge, the pushed commit must have the same Git tree as the pull request's head. For a pull
 * request whose text was edited, head, base and target branch must be unchanged. The newest other run has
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
    if (eventName !== 'pull_request' || event?.action !== 'edited' || event.changes?.base) return null;
    const { base, head } = event.pull_request ?? {};
    if (!isRevision(base?.sha) || !isRevision(head?.sha)) return null;
    const run = newestRun(head.sha);
    return passed(run) && run.pull_requests?.some((pull) => pull.base?.sha === base.sha) ? run.id : null;
  } catch { return null; }
}

/** The files between the base and the head of a pull request, with both sides of a rename. Null if Git cannot tell. */
export function changedFiles({ repoRoot, baseSha, headSha }) {
  const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: 'pipe', maxBuffer: 32 * 1024 * 1024 });
  try {
    git('merge-base', '--is-ancestor', baseSha, headSha);
    git('merge-base', '--is-ancestor', headSha, 'HEAD');
    return git('diff', '--name-only', '--no-renames', '-z', baseSha, headSha, '--').split('\0').filter(Boolean);
  } catch { return null; }
}

export function runImpact({ repoRoot = process.cwd(), env = process.env, execute = execFileSync, write = console.log } = {}) {
  let event = {};
  try { event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')); } catch { /* Without the event there is no comparison. */ }
  const { base, head } = event?.pull_request ?? {};
  const eventName = env.GITHUB_EVENT_NAME;
  const plan = selectImpact({ eventName, branch: eventName === 'pull_request' ? base?.ref : env.GITHUB_REF_NAME,
    baseSha: base?.sha, headSha: head?.sha, testedRun: findTestedRun({ repoRoot, env, event, execute }),
    changedPaths: isRevision(base?.sha) && isRevision(head?.sha) ? changedFiles({ repoRoot, baseSha: base.sha, headSha: head.sha }) : null });
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `checks=${roleList(plan.checks)}\ne2e=${roleList(plan.e2e)}\n`);
  const names = (units) => units.length === UNIT_NAMES.length ? 'all fourteen roles' : units.join(', ') || 'none';
  const summary = `Checks: ${names(plan.checks)}. End to end: ${names(plan.e2e)}. Why: ${plan.reasons.join(', ')}${plan.testedRun ? ` in run ${plan.testedRun}` : ''}.`;
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  write(summary);
  return plan;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { runImpact(); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
