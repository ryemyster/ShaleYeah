import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { END_TO_END_ON_CHANGE, UNIT_NAMES, sharedJobs } from '../ci-impact.mjs';
import { EMPLOYEE_UNITS, jobOf, loadUnitInventory, parseAgents, planWorkspaceTests } from '../ci-units.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const workflow = (file) => readFileSync(path.join(root, '.github/workflows', file), 'utf8');
const reference = workflow('reference-qualification.yml'), main = workflow('ci.yml');
/** Job name to its lines. */
const jobs = (text) => Object.fromEntries(text.slice(text.indexOf('\njobs:\n') + 7).split(/\n(?=  [a-z][a-z-]*:\n)/).map((job) => [/^\s*([a-z-]+):/.exec(job)[1], job]));
const steps = (job) => job.split(/\n(?=\s+- (?:name|uses|run):)/);
function fixture() {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'ci-fleet-inventory-'));
  const files = EMPLOYEE_UNITS.flatMap(({ agentDir, serverDir, shapeGuard }) => [`${agentDir}/app/agent.py`, `${agentDir}/pyproject.toml`, shapeGuard,
    `${serverDir}/package.json`]).concat(['.github/workflows/ci.yml', '.github/workflows/reference-qualification.yml']);
  for (const file of files) {
    mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    copyFileSync(path.join(root, file), path.join(directory, file));
  }
  return { directory, close: () => rmSync(directory, { recursive: true, force: true }) };
}

for (const row of EMPLOYEE_UNITS) {
  const { unit, serverDir, agentDir, ownerScript, ownsFullSuite, shared } = row;
  test(`${unit} has one job that runs all its tests, and its end-to-end steps only when asked`, () => {
    const [job, inputs] = unit === 'qa' ? [`\n${jobOf(main, row)}`, 'needs.impact.outputs'] : [`\n${jobOf(reference, row)}`, 'inputs'];
    // An agent of the shared jobs has a second one for its end-to-end run.
    const last = shared ? `\n${jobOf(reference, { ...row, job: 'agent-end-to-end' })}` : job;
    assert.ok(job.includes(shared ? "\n    if: inputs.agents != '[]'\n" : `\n    if: contains(${inputs}.checks, ',${unit},')\n`), 'the job waits for its own role');
    if (shared) assert.ok(last.includes("\n    if: inputs.end-to-end != '[]'\n"));
    // Only the list of selected agents decides what a placeholder means.
    for (const text of [job, last]) assert.doesNotMatch(text, /\$\{\{ matrix\./);
    assert.match(job, /\bpytest\s+tests(?:\s|$)/);
    assert.match(job, /--cov-fail-under=9\d/);
    if (ownsFullSuite) assert.match(job, new RegExp(`pnpm (?:--dir ${serverDir} )?${ownerScript}(?:\\s|$)`));
    for (const text of [job, last]) assert.doesNotMatch(text, /continue-on-error|--deselect|--ignore|test-name-pattern/);

    const endToEnd = steps(last).filter((step) => /scripts\/check-(?:extraction|containers|employee-containers)\.|qualify-compositions/.test(step));
    assert.ok(endToEnd.some((step) => step.includes(serverDir) && step.includes('scripts/check-extraction.mjs')));
    const containers = endToEnd.filter((step) => /check-(?:employee-)?containers/.test(step));
    const hasImage = existsSync(path.join(root, agentDir, 'Dockerfile'));
    if (shared) assert.deepEqual([shared.containers, containers.length], [hasImage, 1], 'the list says whether there is an image to test');
    else assert.equal(containers.length > 0, hasImage);
    if (shared) assert.deepEqual(endToEnd.map((step) => /\n\s+if: (.+)/.exec(step)?.[1]), [undefined, 'matrix.containers']);
    else for (const step of endToEnd) assert.ok(step.includes(`contains(${inputs}.e2e, ',${unit},')`), step.slice(0, 90));
  });
}

test('the branch protection of develop finds the checks that it requires', () => {
  // A skipped job still reports its name. That needs the calling job to run always, without a condition.
  assert.match(jobs(reference).reference, /\n    name: Geologist and Geowiz qualification\n/);
  assert.match(jobs(main)['pr-checks'], /\n    name: PR checks\n    if: always\(\)\n/);
  assert.doesNotMatch(jobs(main)['reference-qualification'], /\n    if:/);
});

test('every caller names the roles, and a release names all of them', (t) => {
  for (const input of ['checks', 'e2e', 'agents', 'end-to-end']) {
    assert.match(reference, new RegExp(`\\n      ${input}:\\n        type: string\\n        required: true\\n`));
    assert.ok(`${jobs(main)['reference-qualification']}\n`.includes(`\n      ${input}: \${{ needs.impact.outputs.${input} }}\n`));
    assert.ok(`${jobs(workflow('release.yml'))['reference-qualification']}\n`.includes(`\n      ${input}: \${{ needs.roles.outputs.${input} }}\n`));
  }
  assert.match(jobs(workflow('release.yml')).roles, /run: node scripts\/ci-impact\.mjs --every-role/);
  const directory = mkdtempSync(path.join(os.tmpdir(), 'ci-release-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const output = path.join(directory, 'output');
  // The event of a real tag. Without the option, an earlier run of the same files would be reused.
  execFileSync(process.execPath, [path.join(root, 'scripts/ci-impact.mjs'), '--every-role'], { cwd: root, stdio: 'pipe',
    env: { PATH: process.env.PATH, GITHUB_EVENT_NAME: 'push', GITHUB_REF_NAME: 'v1.0.0', GITHUB_OUTPUT: output } });
  const values = Object.fromEntries(readFileSync(output, 'utf8').trim().split('\n').map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  assert.equal(values.checks, `,${UNIT_NAMES.join(',')},`);
  assert.equal(values.e2e, values.checks);
  assert.equal(JSON.parse(values.agents).length, 11);
  assert.equal(values['end-to-end'], values.agents);
});

test('a shared job starts once for each selected agent, and one failure stops no other', () => {
  const { agent, 'agent-end-to-end': endToEnd } = jobs(reference);
  assert.match(agent, /\n      fail-fast: false\n      matrix:\n        include: \$\{\{ fromJSON\(inputs\.agents\) \}\}\n/);
  assert.match(endToEnd, /\n      fail-fast: false\n      matrix:\n        include: \$\{\{ fromJSON\(inputs\.end-to-end\) \}\}\n/);
  assert.deepEqual(sharedJobs(['geologist', 'qa']), [], 'they have their own jobs');
  assert.deepEqual(sharedJobs(['market', 'drilling']).map(({ unit }) => unit), ['market', 'drilling']);
  // Every value that the job uses is in every row.
  const used = new Set([...`${agent}${endToEnd}`.matchAll(/matrix\.(\w+)/g)].map(([, key]) => key));
  for (const row of sharedJobs(UNIT_NAMES)) for (const key of used) assert.ok(row[key] !== undefined, `${row.unit}: ${key}`);
});

test('a mistake in the list of agents stops the CI', () => {
  const text = readFileSync(path.join(root, 'scripts/ci-agents.json'), 'utf8');
  const rows = JSON.parse(text);
  assert.equal(parseAgents(text).length, 14);
  assert.deepEqual(END_TO_END_ON_CHANGE, rows.filter((row) => row.endToEnd).map((row) => row.unit));
  const market = rows.find((row) => row.unit === 'market');
  for (const bad of [{}, [], [null], [market, market], ...[{ agent: '../x' }, { server: undefined }, { prefix: 'a b' }, { containers: undefined },
    { endToEnd: 'yes' }, { name: '$(id)' }, { job: 'agent' }].map((change) => [{ ...market, ...change }])])
    assert.throws(() => parseAgents(JSON.stringify(bad)), JSON.stringify(bad));
});

test('the final check accepts success and skipped jobs, and nothing else', () => {
  const job = jobs(main)['pr-checks'];
  const others = Object.keys(jobs(main)).filter((name) => name !== 'pr-checks').sort();
  assert.deepEqual(/needs: \[(.*)\]/.exec(job)[1].split(', ').sort(), others, 'it waits for every other job');
  const rule = /jq --exit-status '([^']+)'/.exec(job)[1];
  const passes = (results) => { try { execFileSync('jq', ['--exit-status', rule], { input: JSON.stringify(results), stdio: 'pipe' }); return true; } catch { return false; } };
  assert.equal(passes(['success', 'success', 'skipped']), true);
  for (const bad of ['failure', 'cancelled', '', null]) assert.equal(passes(['success', bad]), false, String(bad));
});

test('files that were tested before start no other job, and a broken delivery rule stops the rest', () => {
  const { impact, workspace } = jobs(main);
  assert.match(workspace, /\n    needs: impact\n    if: needs\.impact\.outputs\.tested != 'true'\n/);
  assert.ok(steps(impact).some((step) => /node scripts\/sdlc\.mjs ci/.test(step) && step.includes("github.base_ref == 'develop'")));
  assert.doesNotMatch(workspace, /sdlc\.mjs ci/);
  for (const [name, job] of Object.entries(jobs(main))) if (name !== 'impact' && name !== 'pr-checks') assert.match(job, /\n    needs: impact\n/, name);
});

test('the weekly run checks the libraries of develop for known vulnerabilities, in every project', () => {
  const audit = jobs(workflow('weekly.yml'))['known-vulnerabilities'];
  assert.match(audit, /ref: develop\n/);
  assert.match(audit, /run: bash scripts\/audit-libraries\.sh\n/);
  assert.doesNotMatch(audit, /continue-on-error|\|\| true/);
  const script = readFileSync(path.join(root, 'scripts/audit-libraries.sh'), 'utf8');
  assert.match(script, /git ls-files '\*uv\.lock'/, 'finds the Python projects itself, so a new one is included');
  assert.match(script, /uv audit --locked/);
  assert.match(script, /pnpm audit --audit-level high/);
});

test('the weekly run starts the full CI on develop and waits for its result', () => {
  const weekly = workflow('weekly.yml');
  assert.match(weekly, /schedule:\n\s+- cron: /);
  assert.match(weekly, /gh workflow run ci\.yml --ref develop/);
  assert.match(weekly, /gh run watch "\$run" --exit-status/);
  assert.match(main, /\n  workflow_dispatch:\n/);
});

test('a role without its shape guard, its whole test suite or a job that runs it fails the audit', () => {
  for (const mutate of [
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

test('workspace execution delegates only complete owning suites and retains shared, Geowiz and unknown tests', () => {
  const inventory = loadUnitInventory(root);
  const dirs = [...EMPLOYEE_UNITS.map(({ serverDir }) => serverDir), 'sdk', 'contracts', 'connectors', 'orchestrator'];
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

test('a PR runs the shared suites, its own server and nothing it cannot affect', () => {
  const inventory = loadUnitInventory(root);
  const dirs = [...EMPLOYEE_UNITS.map(({ serverDir }) => serverDir), 'sdk', 'contracts', 'connectors', 'orchestrator'];
  const packages = dirs.map((dir) => {
    const manifest = JSON.parse(readFileSync(path.join(root, dir, 'package.json'), 'utf8'));
    return { dir, name: manifest.name, testScript: manifest.scripts?.test ?? null };
  });
  const docs = planWorkspaceTests({ inventory, packages, selected: [] });
  assert.equal(docs.delegated.length, 0);
  assert.deepEqual(docs.run.map((row) => row.dir), ['sdk', 'contracts', 'connectors']);
  assert.equal(docs.notApplicable.filter((row) => row.reason === 'unaffected-by-this-change').length, 14);
  const narrow = planWorkspaceTests({ inventory, packages, selected: ['investment'] });
  assert.deepEqual(narrow.delegated.map((row) => row.unit), ['investment']);
  assert.equal(narrow.run.length, 3);
  assert.ok(planWorkspaceTests({ inventory, packages, selected: ['geologist'] }).run.some((row) => row.dir === 'servers/geowiz'));
});

test('a new commit stops the older run of its pull request, and an edited description does not', () => {
  for (const file of ['ci.yml', 'codeql.yml', 'gitleaks.yml']) {
    const block = workflow(file).match(/^concurrency:\n([\s\S]*?)(?=^\S|(?![\s\S]))/m)?.[1] ?? '';
    for (const field of ['github.workflow', 'github.event_name', 'github.event.pull_request.number', 'github.ref', 'github.sha'])
      assert.ok(block.includes(field), `${file}: ${field}`);
    assert.ok(block.includes("cancel-in-progress: ${{ github.event_name == 'pull_request'" + (file === 'ci.yml' ? " && github.event.action != 'edited'" : '') + ' }}'), file);
  }
});

test('Dependabot does not start its pull requests again after every merge', () => {
  const ecosystems = readFileSync(path.join(root, '.github/dependabot.yml'), 'utf8').split('- package-ecosystem:').slice(1);
  assert.equal(ecosystems.length, 2);
  for (const ecosystem of ecosystems) assert.match(ecosystem, /\n    rebase-strategy: "disabled"\n/);
});

test('every job has a time limit, and only the one that waits for another run may take over an hour', () => {
  const limits = readdirSync(path.join(root, '.github/workflows')).flatMap((file) => Object.entries(jobs(workflow(file)))
    // A job that calls another workflow has no runner of its own.
    .filter(([, job]) => job.includes('\n    runs-on:'))
    .map(([name, job]) => ({ job: `${file}:${name}`, minutes: Number(/\n    timeout-minutes: (\d+)\n/.exec(job)?.[1]) })));
  assert.ok(limits.length > 10);
  assert.deepEqual(limits.filter(({ minutes }) => !(minutes > 0)), [], 'jobs without a limit');
  // `findTestedRun` waits up to an hour for a run that tests the same files.
  assert.deepEqual(limits.filter(({ minutes }) => minutes > 60).map(({ job }) => job), ['ci.yml:impact', 'weekly.yml:full-run']);
});

test('uv neither searches the repository for a cache key nor stores a cache', () => {
  const attempts = readFileSync(path.join(root, '.github/actions/install-uv/action.yml'), 'utf8').split('uses: astral-sh/setup-uv@').slice(1);
  assert.equal(attempts.length, 2);
  for (const attempt of attempts) assert.match(attempt, /\n\s+enable-cache: false\n/);
  // Every workflow uses this one action, so the setting holds everywhere.
  for (const file of readdirSync(path.join(root, '.github/workflows'))) assert.doesNotMatch(workflow(file), /astral-sh\/setup-uv@/, file);
});

test('one release starts once, and runs only the suites that no role job in it has run', () => {
  const release = workflow('release.yml');
  const triggers = /\non:\n([\s\S]*?)\n(?=\S)/.exec(release)[1];
  // Publishing a release creates its tag. A second trigger would test the same commit again.
  assert.match(triggers, /  push:\n    tags:\n      - 'v\*'\n/);
  assert.doesNotMatch(triggers, /^  release:/m);
  const { 'reference-qualification': roles, release: job } = jobs(release);
  assert.match(roles, /uses: \.\/\.github\/workflows\/reference-qualification\.yml/);
  assert.match(job, /\n    needs: reference-qualification\n/);
  assert.doesNotMatch(job, /turbo test/);
  assert.match(job, /\n\s+node scripts\/ci-workspace-tests\.mjs\n/, 'the shared packages and Geowiz');
  const elsewhere = EMPLOYEE_UNITS.filter((unit) => !unit.workflow.endsWith('/reference-qualification.yml'));
  assert.deepEqual(elsewhere.map(({ unit }) => unit), ['qa']);
  for (const { serverDir } of elsewhere) assert.ok(job.includes(`pnpm --dir ${serverDir} test\n`), `no role job of a release runs ${serverDir}`);
});

test('CodeQL reads the source without installing packages', () => {
  const analyze = jobs(workflow('codeql.yml')).analyze;
  assert.match(analyze, /codeql-action\/analyze@/);
  assert.doesNotMatch(analyze, /pnpm|setup-node/);
});
