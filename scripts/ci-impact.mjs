import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { AGENT_LIST, EMPLOYEE_UNITS, parseAgents } from './ci-units.mjs';

export const UNIT_NAMES = Object.freeze(EMPLOYEE_UNITS.map(({ unit }) => unit));
const isRevision = (value) => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const isRun = (value) => Number.isSafeInteger(value) && value > 0;

/**
 * The roles that also run end to end when their code changes: installed outside the checkout, and in containers.
 * `endToEnd` in the list becomes true when a role's milestone starts. Until then it runs end to end every week and before a release.
 */
export const END_TO_END_ON_CHANGE = Object.freeze(EMPLOYEE_UNITS.filter(({ endToEnd }) => endToEnd).map(({ unit }) => unit));
/** Uses all shared code, so it stands for the others when that changes. They follow in the weekly run. */
const REFERENCE = 'geologist';
const agentOwners = Object.fromEntries(EMPLOYEE_UNITS.map((unit) => [path.basename(unit.agentDir), unit.unit]));
const serverOwners = Object.fromEntries(EMPLOYEE_UNITS.map((unit) => [path.basename(unit.serverDir), unit.unit]));
const shared = /^(?:sdk|contracts|connectors|evaluations)\/(?:(?:employee|python)\/)?(.+)$/;
const buildSettings = /^(?:turbo|tsconfig(?:\.base)?)\.json$/;
/** These can break any role, whatever it uses: library versions, and what decides what is tested at all. */
const libraries = /^(?:pnpm-lock\.yaml|pnpm-workspace\.yaml|(?:.+\/)?uv\.lock)$/;
const pipeline = [/^\.github\/actions\//, /^\.github\/workflows\/(?:ci|reference-qualification)\.yml$/, /^scripts\/ci-[a-z-]+\.mjs$/, /^\.nvmrc$/];
/** The workspace job tests these. */
const workspaceOnly = [/^\.github\//, /^scripts\/(?:tests|git-hooks)\//, /^scripts\/[a-z-]+\.(?:mjs|md|sh)$/, /^\.agents\//,
  /^(?:package\.json|\.jscpd\.json|\.gitignore)$/];
const own = (map, key) => typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : undefined;

function validPath(value) {
  return typeof value === 'string' && value.length > 0 && !value.startsWith('/') &&
    !/[\x00-\x1f\x7f\\]/.test(value) && !value.split('/').some((part) => part === '.' || part === '..');
}

const isDocument = (inside) => inside.startsWith('docs/') || inside === '.env.example' || /^[A-Z_]+\.md$/.test(inside);
/** Tests cannot change what is installed. The extraction tests and fixtures are themselves the end-to-end run. */
const isTest = (inside) => inside.startsWith('tests/') && !/^tests\/(?:extraction|fixtures)\//.test(inside);

/** The one agent whose own row is new or different in the list, or null if more changed or nothing can be compared. */
export function changedAgent(before, after) {
  try {
    const [old, current] = [parseAgents(before), parseAgents(after)];
    const row = (rows, unit) => JSON.stringify(rows.find((item) => item.unit === unit));
    const changed = current.filter(({ unit }) => row(old, unit) !== row(current, unit));
    const removed = old.some(({ unit }) => !row(current, unit));
    return changed.length === 1 && !removed ? changed[0].unit : null;
  } catch { return null; }
}

/** What one changed file needs: whose quick checks, and whose end-to-end run. `broad` means every role's checks. */
function needsOf(file, listedAgent) {
  if (!validPath(file)) return { broad: 'invalid_path' };
  if (file === AGENT_LIST) return UNIT_NAMES.includes(listedAgent) ? { reason: `listed:${listedAgent}`, checks: [listedAgent], e2e: [listedAgent] } : { broad: 'pipeline' };
  if (pipeline.some((rule) => rule.test(file))) return { broad: 'pipeline' };
  const [, root, name, rest = ''] = /^([^/]+)\/([^/]+)(?:\/(.*))?$/.exec(file) ?? [];
  if (root === 'agents' || root === 'servers') {
    const owner = own(root === 'agents' ? agentOwners : serverOwners, name);
    if (!owner || !rest) return { broad: 'unknown_path' };
    // An employee and its server concern nobody else.
    return { reason: `unit:${owner}`, checks: [owner], e2e: isDocument(rest) || isTest(rest) ? [] : [owner] };
  }
  if (libraries.test(file)) return { broad: 'libraries' };
  const inside = shared.exec(file)?.[1];
  if (inside && isDocument(inside)) return { reason: 'documentation', checks: [], e2e: [] };
  if (inside) return { reason: 'shared_code', checks: [REFERENCE], e2e: isTest(inside) ? [] : [REFERENCE] };
  if (buildSettings.test(file)) return { reason: 'build_settings', checks: [REFERENCE], e2e: [REFERENCE] };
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
export function selectImpact({ eventName, branch, baseSha, headSha, changedPaths, listedAgent = null, testedRun = null }) {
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
      const needs = needsOf(file, listedAgent);
      if (needs.broad) add(needs.broad, UNIT_NAMES, END_TO_END_ON_CHANGE);
      else add(needs.reason, needs.checks, needs.e2e.filter((unit) => END_TO_END_ON_CHANGE.includes(unit)));
    }
  }
  const inOrder = (units) => UNIT_NAMES.filter((unit) => units.has(unit));
  return { checks: inOrder(checks), e2e: inOrder(e2e), reasons: [...reasons].sort(), testedRun };
}

/** A workflow asks `contains(list, ',legal,')`, so every name stands between commas. */
export const roleList = (units) => `,${units.join(',')},`;
/** The rows of a shared job, one for each selected agent that has no job of its own. */
export const sharedJobs = (units) => EMPLOYEE_UNITS.filter(({ unit, shared }) => shared && units.includes(unit)).map(({ shared }) => shared);
/** The names in such a list. Without a list, every role. */
export function rolesIn(list) {
  if (!list) return UNIT_NAMES;
  const names = list.split(',').filter(Boolean);
  if (!list.startsWith(',') || !list.endsWith(',') || names.some((name) => !UNIT_NAMES.includes(name))) throw new Error('invalid_role_list');
  return names;
}

/**
 * An earlier CI run that tested exactly these files, for at least the same roles, or null.
 *
 * "The same files" means the same Git tree. The run of this very commit counts, and so does a run of every role on
 * another commit with this tree, for example after a merge that only joins two histories.
 * If that run is still going, for example after a merge before its checks finished, this waits for it instead
 * of testing the same files twice. The newest such run decides. Any doubt or API problem means null.
 */
export function findTestedRun({ repoRoot, env, event, execute = execFileSync }) {
  const { GITHUB_REPOSITORY: repository, GITHUB_SHA: sha, GITHUB_EVENT_NAME: eventName, GITHUB_RUN_ID: runId } = env;
  const get = (suffix) => JSON.parse(execute('gh', ['api', '--method', 'GET', `repos/${repository}/${suffix}`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 }));
  try {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '') || !isRevision(sha)) return null;
    let head, branch;
    if (eventName === 'pull_request') [head, branch] = [event.pull_request.head.sha, event.pull_request.base.ref];
    else if (eventName === 'push') {
      const merged = get(`commits/${sha}/pulls`).filter((pull) => pull.merge_commit_sha === sha && pull.merged_at);
      if (merged.length === 1) [head, branch] = [merged[0].head?.sha, env.GITHUB_REF_NAME];
    }
    if (!isRevision(head)) return null;
    const tree = execute('git', ['rev-parse', `${sha}^{tree}`], { cwd: repoRoot, encoding: 'utf8', stdio: 'pipe' }).trim();
    // Only a run by hand or the pull request from our own develop branch ran every role.
    const everyRole = (run) => run.event === 'workflow_dispatch' ||
      (run.event === 'pull_request' && run.head_branch === 'develop' && run.head_repository?.full_name === repository);
    const enough = (run) => run.head_commit?.tree_id === tree &&
      (everyRole(run) || (branch === 'develop' && run.event === 'pull_request' && run.head_sha === head));
    for (let minutes = 0; minutes < 60; minutes++) {
      const [run] = get('actions/workflows/ci.yml/runs?per_page=100').workflow_runs
        // Only older runs: two runs that wait for each other would never end.
        .filter((item) => isRun(item.id) && item.id < Number(runId) && item.conclusion !== 'cancelled' && enough(item))
        .sort((a, b) => b.id - a.id);
      if (!run) return null;
      if (run.status === 'completed') return run.conclusion === 'success' ? run.id : null;
      execute('sleep', ['60']);
    }
  } catch { /* No clear answer. */ }
  return null;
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

/** The list of agents on both sides of a pull request, compared. */
function listedAgentOf({ repoRoot, baseSha, headSha }) {
  const at = (sha) => execFileSync('git', ['show', `${sha}:${AGENT_LIST}`], { cwd: repoRoot, encoding: 'utf8', stdio: 'pipe' });
  try { return changedAgent(at(baseSha), at(headSha)); } catch { return null; }
}

export function runImpact({ repoRoot = process.cwd(), env = process.env, execute = execFileSync, write = console.log } = {}) {
  let event = {};
  try { event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')); } catch { /* Without the event there is no comparison. */ }
  const { base, head } = event?.pull_request ?? {};
  const eventName = env.GITHUB_EVENT_NAME;
  const sides = isRevision(base?.sha) && isRevision(head?.sha) ? { repoRoot, baseSha: base.sha, headSha: head.sha } : null;
  const plan = selectImpact({ eventName, branch: eventName === 'pull_request' ? base?.ref : env.GITHUB_REF_NAME,
    baseSha: base?.sha, headSha: head?.sha, testedRun: findTestedRun({ repoRoot, env, event, execute }),
    changedPaths: sides && changedFiles(sides), listedAgent: sides && listedAgentOf(sides) });
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `checks=${roleList(plan.checks)}\ne2e=${roleList(plan.e2e)}\nagents=${JSON.stringify(sharedJobs(plan.checks))}\nend-to-end=${JSON.stringify(sharedJobs(plan.e2e))}\ntested=${plan.testedRun !== null}\n`);
  const names = (units) => units.length === UNIT_NAMES.length ? 'all fourteen roles' : units.join(', ') || 'none';
  const summary = `Checks: ${names(plan.checks)}. End to end: ${names(plan.e2e)}. Why: ${plan.reasons.join(', ')}${plan.testedRun ? ` in run ${plan.testedRun}` : ''}.`;
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  write(summary);
  return plan;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  // A release tests every role again, whatever ran before.
  const env = process.argv.includes('--every-role') ? { ...process.env, GITHUB_EVENT_NAME: 'workflow_dispatch' } : process.env;
  try { runImpact({ env }); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
