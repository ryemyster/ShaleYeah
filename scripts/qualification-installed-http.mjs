/** Authoring driver over an already extracted production tool and installed employee. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const controls = ['authenticated-discovery', 'anonymous-denied', 'native-work', 'exact-review', 'restart-resume', 'source-revocation'];
const hash = async (file) => createHash('sha256').update(await readFile(file)).digest('hex');

/** An extraction is an independent process tree, including when its caller is node:test. */
export function standaloneTestEnvironment(environment) {
  const result = { ...environment };
  delete result.NODE_TEST_CONTEXT;
  return result;
}

/** The first failing test and the end: long output would otherwise hide what went wrong. */
export function failureOutput(output) {
  const lines = output.split('\n');
  const first = lines.findIndex((line) => /^\s*(?:not ok |✖ )/.test(line));
  const around = first < 0 ? [] : [...lines.slice(Math.max(0, first - 5), first + 40), '[...]'];
  return [...around, output.slice(-16000)].join('\n');
}

export function requiredCallerInputUtilities(unit) {
  return unit === 'economist' ? ['calculate_dcf', 'analyze_economics', 'sensitivity_analysis'] :
    unit === 'reservoir' ? ['generate_type_curve', 'calculate_eur'] : [];
}

export function validateInstalledCatalog(observed) {
  const catalog = observed.catalog;
  const utilities = observed.callerInputUtilities;
  assert.ok(Array.isArray(catalog) && catalog.length > 0 && catalog.length <= 256 &&
    new Set(catalog.map((tool) => tool.name)).size === catalog.length);
  for (const tool of catalog) assert.ok(typeof tool.name === 'string' && /^[A-Za-z0-9_.-]{1,128}$/.test(tool.name) &&
    /^[a-f0-9]{64}$/.test(tool.inputSchemaSha256) && /^[a-f0-9]{64}$/.test(tool.outputSchemaSha256));
  const required = requiredCallerInputUtilities(observed.unit);
  assert.ok(Array.isArray(utilities) && utilities.length === required.length && required.every((name) =>
    catalog.some((tool) => tool.name === name) && utilities.filter((tool) => tool.name === name &&
      tool.stockHttp === 'denied' && tool.stdio === 'owning-installed-cli').length === 1));
  return { catalog: catalog.map(({ name, inputSchemaSha256, outputSchemaSha256 }) => ({ name, inputSchemaSha256, outputSchemaSha256 })),
    callerInputUtilities: utilities.map(({ name, stockHttp, stdio }) => ({ name, stockHttp, stdio })) };
}

export async function qualifyInstalledHttp({ repo, root, unit, server, agent, tool, installed, destination,
  codeRevision, testEnv, run, env = process.env, testFile = 'tests/native-context.test.ts' }) {
  const keys = Object.keys(testEnv).filter((key) => key.endsWith('_TEST_PYTHON'));
  assert.equal(keys.length, 1, 'One installed employee executable is required');
  const prefix = keys[0].slice(0, -'_TEST_PYTHON'.length);
  const fixture = path.join(root, 'checks/qualification-http-peer.mjs');
  await copyFile(path.join(repo, 'scripts/qualification-http-peer.mjs'), fixture);
  await copyFile(path.join(repo, 'scripts/qualification-installed-http.mjs'), path.join(root, 'checks/qualification-installed-http.mjs'));
  const observationFile = path.join(root, 'checks', `${unit}-http-observation.json`);
  await run(process.execPath, ['--import', 'tsx', '--test', '--test-concurrency=1', testFile], tool, {
    ...testEnv, QUALIFICATION_HTTP_PEER_MODULE: fixture,
    [`${prefix}_TEST_TRANSPORT`]: 'http',
    [`${prefix}_TEST_HTTP_LAUNCHER`]: path.join(installed, 'examples/local-http.mjs'),
    [`${prefix}_TEST_HTTP_OBSERVATION`]: observationFile,
    [`${prefix}_TEST_TRACE_DIRECTORY`]: path.join(root, 'http-native-traces'),
  });
  return recordInstalledHttp({ repo, root, unit, server, agent, tool, destination,
    codeRevision, observationFile, env });
}

/** Bind an owning journey's completed observations to its actual distribution bytes. */
export async function recordInstalledHttp({ repo, root, unit, server, agent, tool, destination,
  codeRevision, observationFile, env = process.env }) {
  const observed = JSON.parse(await readFile(observationFile, 'utf8'));
  const catalog = validateInstalledCatalog(observed);
  assert.ok(observed.unit === unit && observed.status === 'passed' &&
    observed.transport?.mode === 'http' && observed.transport.protocol === '2026-07-28' &&
    observed.transport.mocked === false && Number.isSafeInteger(observed.serverStarts) && observed.serverStarts >= 3 &&
    Number.isSafeInteger(observed.wireAdditionalSuccesses) && observed.wireAdditionalSuccesses > 0,
  'Installed real HTTP execution and server restart are required');
  assert.ok(Array.isArray(observed.providers) && observed.providers.length === 2 &&
    ['gemini', 'anthropic'].every((provider) => observed.providers.includes(provider)));
  assert.ok(Array.isArray(observed.controls) && observed.controls.length === controls.length && controls.every((id) =>
    observed.controls.filter((control) => control.id === id && control.status === 'passed').length === 1));
  const agentRoot = path.join(repo, 'agents', agent);
  const project = await readFile(path.join(agentRoot, 'pyproject.toml'), 'utf8');
  const projectName = /^name = "([A-Za-z0-9_-]+)"$/m.exec(project)?.[1];
  assert.ok(projectName);
  const wheels = (await readdir(path.join(root, 'wheels'))).filter((file) =>
    file.startsWith(`${projectName.replaceAll('-', '_')}-`) && file.endsWith('.whl'));
  const archives = (await readdir(path.join(root, 'npm'))).filter((file) =>
    file.startsWith(`shaleyeah-server-${server}-`) && file.endsWith('.tgz'));
  assert.equal(wheels.length, 1, 'An exact installed employee wheel is required');
  assert.equal(archives.length, 1, 'An exact installed tool archive is required');
  const report = { kind: 'shaleyeah.installed-http/v1', unit, status: 'passed', qualification: 'fixture',
    professionalAcceptance: false, codeRevision, runId: Number(env.GITHUB_RUN_ID) || null,
    runAttempt: Number(env.GITHUB_RUN_ATTEMPT) || null,
    profileSha256: await hash(path.join(agentRoot, 'tests/eval/performance_profile.json')),
    agentLockSha256: await hash(path.join(agentRoot, 'uv.lock')),
    installation: { toolArchiveSha256: await hash(path.join(root, 'npm', archives[0])),
      employeeWheelSha256: await hash(path.join(root, 'wheels', wheels[0])),
      productionLockSha256: await hash(path.join(tool, 'package-lock.json')) },
    transport: observed.transport, serverStarts: observed.serverStarts, wireAdditionalSuccesses: observed.wireAdditionalSuccesses,
    providers: observed.providers, controls: observed.controls, ...catalog };
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(path.join(path.dirname(destination), `${unit}-installed-http.json`), `${JSON.stringify(report, null, 2)}\n`,
    { mode: 0o600, flag: 'wx' });
  return report;
}
