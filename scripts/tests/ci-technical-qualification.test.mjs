import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { selectImpact } from '../ci-impact.mjs';
import { loadUnitInventory } from '../ci-units.mjs';

const inventory = loadUnitInventory(process.cwd());
const revision = 'a'.repeat(40), source = 'b'.repeat(40), hash = 'c'.repeat(64);
const scenarios = JSON.parse(readFileSync('contracts/fixtures/composition-conformance.json')).adapterScenarios
  .filter((scenario) => scenario.compositions.some((id) => ['C1', 'C2', 'C3', 'C4', 'C5'].includes(id)));

function fixture(eventName = 'push', changedPaths = ['scripts/ci-technical-qualification.mjs']) {
  const plan = selectImpact({ eventName, codeRevision: revision, headSha: source,
    baseSha: 'd'.repeat(40), changedPaths });
  const run = { id: 123, run_attempt: 2, head_sha: eventName === 'pull_request' ? source : revision,
    event: eventName, path: '.github/workflows/ci.yml' };
  let artifactId = 100;
  return { plan, inventory, run, repository: 'ryemyster/ShaleYeah', runId: 123, runAttempt: 2, codeRevision: revision,
    jobs: inventory.map((unit, i) => ({ id: i + 1, name: unit.jobName, run_id: 123, run_attempt: 2,
      head_sha: run.head_sha, status: 'completed', conclusion: plan.units[unit.unit] ? 'success' : 'skipped' })),
    artifacts: inventory.filter((unit) => plan.units[unit.unit]).flatMap((unit) => unit.artifactPrefixes.map((prefix) => ({
      id: artifactId++, name: `${prefix}-123-2`, size_in_bytes: 100, digest: `sha256:${hash}`, expired: false,
      workflow_run: { id: 123, head_sha: run.head_sha },
    }))),
    modeEvidence: inventory.filter((unit) => plan.units[unit.unit]).map((unit) => ({
      kind: 'shaleyeah.installed-http/v1', unit: unit.unit, codeRevision: revision, runId: 123, runAttempt: 2,
      status: 'passed', qualification: 'fixture', professionalAcceptance: false,
      profileSha256: unit.profileSha256, agentLockSha256: unit.agentLockSha256,
      installation: { toolArchiveSha256: hash, employeeWheelSha256: hash, productionLockSha256: hash },
      transport: { mode: 'http', protocol: '2026-07-28', mocked: false },
      controls: ['authenticated-discovery', 'anonymous-denied', 'native-work', 'exact-review',
        'restart-resume', 'source-revocation'].map((id) => ({ id, status: 'passed' })),
      providers: ['gemini', 'anthropic'],
      wireAdditionalSuccesses: 2,
      catalog: (unit.unit === 'economist' ? ['calculate_dcf', 'analyze_economics', 'sensitivity_analysis'] :
        unit.unit === 'reservoir' ? ['generate_type_curve', 'calculate_eur'] : [`fixture_${unit.unit}`])
        .map((name) => ({ name, inputSchemaSha256: hash, outputSchemaSha256: hash })),
      callerInputUtilities: (unit.unit === 'economist' ? ['calculate_dcf', 'analyze_economics', 'sensitivity_analysis'] :
        unit.unit === 'reservoir' ? ['generate_type_curve', 'calculate_eur'] : [])
        .map((name) => ({ name, stockHttp: 'denied', stdio: 'owning-installed-cli' })),
    })),
    compositionEvidence: { kind: 'shaleyeah.compositions/v1', codeRevision: revision, runId: 123, runAttempt: 2,
      status: 'passed', qualification: 'fixture', professionalAcceptance: false,
      scenarios: scenarios.map(({ id, compositions }) => ({ id, compositions: compositions.filter((id) => id !== 'C6'),
        status: 'passed', evidence: [{ file: 'composition-tests.xml', sha256: hash, test: `adapter:${id}` }] })),
    },
  };
}

test('quick checks need no installed evidence, and never add up to a full qualification', async () => {
  const { buildTechnicalQualification } = await import('../ci-technical-qualification.mjs');
  const input = fixture('pull_request', ['contracts/src/index.ts']);
  const evidence = (units) => input.modeEvidence.filter(({ unit }) => units.includes(unit));
  const report = buildTechnicalQualification({ ...input, modeEvidence: evidence(['geologist']) });
  assert.deepEqual([report.passed, report.fullQualification], [true, false]);
  assert.equal(report.units.find(({ unit }) => unit === 'legal').installedHttp.status, 'not-run');
  assert.equal(report.compositions.status, 'passed');
  assert.equal(buildTechnicalQualification({ ...input, modeEvidence: [] }).passed, false, 'the reference pair must prove it');
});

test('full qualification requires fresh actual role outcomes and installed HTTP evidence for all fourteen roles', async () => {
  const { buildTechnicalQualification } = await import('../ci-technical-qualification.mjs');
  const report = buildTechnicalQualification(fixture());
  assert.equal(report.passed, true);
  assert.equal(report.fullQualification, true);
  assert.equal(report.codeRevision, revision);
  assert.equal(report.units.length, 14);
  assert.equal(report.compositions.scenarios.length, 27);
  assert.equal(report.professionalAcceptanceEstablishedByThisRun, false);
  assert.equal(report.separateAcceptance.issue, 694);
  assert.ok(report.units.every((row) => row.freshQualification && row.installedHttp.status === 'passed'));
});

for (const [name, mutate] of [
  ['missing role mode', (v) => v.modeEvidence.pop()],
  ['duplicate role mode', (v) => v.modeEvidence.push(structuredClone(v.modeEvidence[0]))],
  ['foreign role', (v) => { v.modeEvidence[0].unit = 'unknown'; }],
  ['failed HTTP execution', (v) => { v.modeEvidence[0].status = 'blocked'; }],
  ['stale revision', (v) => { v.modeEvidence[0].codeRevision = source; }],
  ['stale attempt', (v) => { v.modeEvidence[0].runAttempt = 1; }],
  ['foreign run', (v) => { v.modeEvidence[0].runId = 999; }],
  ['foreign profile', (v) => { v.modeEvidence[0].profileSha256 = hash; }],
  ['foreign employee lock', (v) => { v.modeEvidence[0].agentLockSha256 = hash; }],
  ['missing installation identity', (v) => { delete v.modeEvidence[0].installation.employeeWheelSha256; }],
  ['mocked HTTP', (v) => { v.modeEvidence[0].transport.mocked = true; }],
  ['stdio relabeled as HTTP', (v) => { v.modeEvidence[0].transport.mode = 'stdio'; }],
  ['wrong protocol', (v) => { v.modeEvidence[0].transport.protocol = '2025-11-25'; }],
  ['missing provider', (v) => { v.modeEvidence[0].providers.pop(); }],
  ['only the generic HTTP probe ran', (v) => { v.modeEvidence[0].wireAdditionalSuccesses = 0; }],
  ['missing discovered catalog', (v) => { delete v.modeEvidence[0].catalog; }],
  ['lost caller-input utility', (v) => { v.modeEvidence.find((row) => row.unit === 'economist').catalog.pop(); }],
  ['unproved utility policy', (v) => { v.modeEvidence.find((row) => row.unit === 'reservoir').callerInputUtilities[0].stockHttp = 'allowed'; }],
  ['missing review proof', (v) => { v.modeEvidence[0].controls = v.modeEvidence[0].controls.filter((x) => x.id !== 'exact-review'); }],
  ['failed revocation', (v) => { v.modeEvidence[0].controls.at(-1).status = 'failed'; }],
  ['duplicated control', (v) => { v.modeEvidence[0].controls.push(v.modeEvidence[0].controls[0]); }],
  ['invented professional acceptance', (v) => { v.modeEvidence[0].professionalAcceptance = true; }],
  ['failed native job', (v) => { v.jobs[0].conclusion = 'failure'; }],
  ['missing actual artifact', (v) => v.artifacts.pop()],
]) {
  test(`${name} cannot establish technical qualification`, async () => {
    const { buildTechnicalQualification } = await import('../ci-technical-qualification.mjs');
    const input = fixture(); mutate(input);
    const report = buildTechnicalQualification(input);
    assert.equal(report.passed, false);
    assert.equal(report.fullQualification, false);
  });
}

test('every applicable adapter scenario needs current executed evidence, including the hard boundary cases', async () => {
  const { buildTechnicalQualification } = await import('../ci-technical-qualification.mjs');
  for (const scenario of scenarios) {
    const input = fixture();
    input.compositionEvidence.scenarios = input.compositionEvidence.scenarios.filter((row) => row.id !== scenario.id);
    assert.equal(buildTechnicalQualification(input).fullQualification, false, scenario.id);
  }
  for (const mutate of [
    (v) => { v.compositionEvidence.codeRevision = source; },
    (v) => { v.compositionEvidence.runAttempt = 1; },
    (v) => { v.compositionEvidence.status = 'blocked'; },
    (v) => { v.compositionEvidence.scenarios[0].status = 'specified-only'; },
    (v) => { v.compositionEvidence.scenarios[0].evidence = []; },
    (v) => { v.compositionEvidence.scenarios[0].evidence[0].sha256 = 'placeholder'; },
    (v) => { v.compositionEvidence.scenarios[0].evidence[0].file = '../foreign.xml'; },
    (v) => { v.compositionEvidence.scenarios.push(v.compositionEvidence.scenarios[0]); },
    (v) => { v.compositionEvidence.scenarios.push({ id: 'coordinator-handoff', status: 'passed' }); },
  ]) {
    const input = fixture(); mutate(input);
    assert.equal(buildTechnicalQualification(input).fullQualification, false);
  }
});

test('evidence from an earlier attempt counts only for the job that made it then', async () => {
  const { buildTechnicalQualification } = await import('../ci-technical-qualification.mjs');
  const input = fixture();
  const legal = input.inventory.findIndex(({ unit }) => unit === 'legal');
  Object.assign(input.jobs[legal], { started_at: '2026-12-22T19:40:00Z', completed_at: '2026-12-22T19:55:00Z' });
  Object.assign(input.artifacts.find(({ name }) => name.startsWith('legal-')),
    { name: 'legal-qualification-123-1', created_at: '2026-12-22T19:50:00Z' });
  const receipt = input.modeEvidence.find(({ unit }) => unit === 'legal');
  assert.equal(buildTechnicalQualification(input).passed, false, 'the receipt still names the other attempt');
  receipt.runAttempt = 1;
  assert.equal(buildTechnicalQualification(input).passed, true);
  input.modeEvidence.find(({ unit }) => unit === 'risk').runAttempt = 1;
  assert.equal(buildTechnicalQualification(input).passed, false, 'risk ran again, so its old receipt is stale');
});

test('selective PR feedback preserves unaffected roles and cannot claim full candidate qualification', async () => {
  const { buildTechnicalQualification } = await import('../ci-technical-qualification.mjs');
  const input = fixture('pull_request', ['servers/research/src/research-service.ts']);
  delete input.compositionEvidence;
  const report = buildTechnicalQualification(input);
  assert.equal(report.passed, true);
  assert.equal(report.fullQualification, false);
  assert.ok(report.units.some((row) => !row.selected && !row.freshQualification));
  assert.equal(report.units.find((row) => row.unit === 'research').installedHttp.status, 'passed');
});

test('a report entry point fails closed on unavailable evidence without leaking subprocess errors', async (t) => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { runQualification } = await import('../ci-technical-qualification.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'technical-qualification-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const output = path.join(directory, 'report.json');
  const report = await runQualification({ argv: ['--output', output],
    env: {}, collect: () => { throw new Error('PRIVATE_CREDENTIAL'); }, write: () => {} });
  assert.equal(report.passed, false);
  assert.equal(report.fullQualification, false);
  assert.doesNotMatch(readFileSync(output, 'utf8'), /PRIVATE_CREDENTIAL/);
});

test('execution receipts are found in actual upload-artifact directory layouts and duplicate basenames fail closed', async (t) => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { readExecutionReport } = await import('../ci-technical-qualification.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'qualification-artifact-layout-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  mkdirSync(path.join(directory, '_temp'));
  const file = 'research-installed-http.json';
  writeFileSync(path.join(directory, '_temp', file), '{"status":"passed"}');
  assert.deepEqual(readExecutionReport(directory, file), { status: 'passed' });
  writeFileSync(path.join(directory, file), '{"status":"foreign"}');
  assert.throws(() => readExecutionReport(directory, file));
  rmSync(path.join(directory, file));
  symlinkSync(path.join(directory, '_temp', file), path.join(directory, file));
  assert.throws(() => readExecutionReport(directory, file));
  assert.throws(() => readExecutionReport(directory, '../outside.json'));
});

test('the reference artifact can include composition witnesses without duplicating its installed HTTP receipt basename', async (t) => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { readExecutionReport } = await import('../ci-technical-qualification.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'reference-artifact-layout-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const manifest = JSON.parse(readFileSync('scripts/qualification-composition-cases.json'));
  mkdirSync(path.join(directory, 'composition-evidence'));
  const report = { kind: 'shaleyeah.installed-http/v1', unit: 'geologist' };
  writeFileSync(path.join(directory, 'geologist-installed-http.json'), JSON.stringify(report));
  writeFileSync(path.join(directory, 'composition-evidence', manifest.suites.http), JSON.stringify(report));
  assert.deepEqual(readExecutionReport(directory, 'geologist-installed-http.json'), report);
});

test('the collector uses current attempt metadata and exact named artifacts, including nested report layouts', async () => {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const path = await import('node:path');
  const { collectQualificationEvidence, buildTechnicalQualification } = await import('../ci-technical-qualification.mjs');
  const input = fixture();
  const calls = [];
  const execute = (command, args) => {
    calls.push([command, ...args]);
    assert.equal(command, 'gh');
    if (args[0] === 'api') {
      const endpoint = args.find((arg) => arg.startsWith('repos/'));
      if (endpoint.includes('/jobs?')) return JSON.stringify([{ jobs: input.jobs }]);
      if (endpoint.includes('/artifacts?')) return JSON.stringify([{ artifacts: input.artifacts }]);
      assert.ok(endpoint.endsWith('/attempts/2'));
      return JSON.stringify(input.run);
    }
    assert.deepEqual(args.slice(0, 3), ['run', 'download', '123']);
    const name = args[args.indexOf('--name') + 1];
    const directory = path.join(args[args.indexOf('--dir') + 1], '_temp');
    mkdirSync(directory, { recursive: true });
    const unit = input.inventory.find((unit) => unit.artifactPrefixes.some((prefix) => name === `${prefix}-123-2`));
    assert.ok(unit);
    if (!name.startsWith('reference-qualification-')) writeFileSync(path.join(directory, `${unit.unit}-installed-http.json`),
      JSON.stringify(input.modeEvidence.find((row) => row.unit === unit.unit)));
    if (name.startsWith('reference-extraction-')) writeFileSync(path.join(directory, 'composition-qualification.json'), JSON.stringify(input.compositionEvidence));
    return '';
  };
  const actual = collectQualificationEvidence(input, { execute });
  assert.equal(actual.modeEvidence.length, 14);
  assert.equal(buildTechnicalQualification({ ...input, ...actual }).fullQualification, true);
  assert.equal(calls.filter((call) => call[1] === 'run').length, 15);
  input.jobs[0].conclusion = 'failure';
  const before = calls.length;
  assert.deepEqual(collectQualificationEvidence(input, { execute }).modeEvidence, []);
  assert.equal(calls.length - before, 3, 'A failed actual job must stop before artifact download');
});

test('the entry point writes a full bound report and summary only from valid current execution evidence', async (t) => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { runQualification, renderQualification } = await import('../ci-technical-qualification.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'technical-qualification-entry-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const input = fixture();
  const actual = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  input.codeRevision = actual; input.plan.codeRevision = actual; input.run.head_sha = actual;
  for (const job of input.jobs) job.head_sha = actual;
  for (const artifact of input.artifacts) artifact.workflow_run.head_sha = actual;
  for (const mode of input.modeEvidence) mode.codeRevision = actual;
  input.compositionEvidence.codeRevision = actual;
  const output = path.join(directory, 'qualification.json'), summary = path.join(directory, 'summary.md');
  const env = { GITHUB_REPOSITORY: input.repository, GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '2',
    GITHUB_SHA: actual, CI_PLAN_JSON: JSON.stringify(input.plan), GITHUB_STEP_SUMMARY: summary };
  const options = { argv: ['--output', output], env, collect: async () => input, write: () => {} };
  assert.equal((await runQualification(options)).fullQualification, true);
  assert.equal(JSON.parse(readFileSync(output, 'utf8')).codeRevision, actual);
  assert.match(readFileSync(summary, 'utf8'), /Full candidate: \*\*qualified\*\*/);
  assert.match(readFileSync(`${output}.md`, 'utf8'), /Mandatory compositions: passed/);
  const failed = await runQualification({ ...options, collect: () => { throw new Error('PRIVATE_CREDENTIAL'); } });
  assert.equal(failed.fullQualification, false);
  assert.doesNotMatch(readFileSync(output, 'utf8'), /PRIVATE_CREDENTIAL/);
  assert.match(renderQualification(failed), /not established/);
  assert.equal((await runQualification({ ...options, env: { ...env, GITHUB_SHA: 'f'.repeat(40) } })).passed, false);
  await assert.rejects(runQualification({ ...options, argv: [] }), /output/);
});
