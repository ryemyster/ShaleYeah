import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { startHttpPeer } from '../qualification-http-peer.mjs';

test('HTTP fixture startup failure closes its owned process and exposes no raw launcher diagnostics', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'qualification-http-failure-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const launcher = path.join(root, 'failed-launcher.mjs'), tokenFile = path.join(root, 'token');
  await writeFile(launcher, 'console.error("PRIVATE_CREDENTIAL_IN_DIAGNOSTICS"); process.exitCode = 1;\n');
  await writeFile(tokenFile, 'fixture-only-access-credential', { mode: 0o600 });
  await assert.rejects(startHttpPeer({ unit: 'research', launcher, configurationEnv: 'RESEARCH_HTTP_CONFIG_FILE',
    bindingKey: 'researchConfigFile', bindingFile: path.join(root, 'binding.json'), root, tokenFile,
    task: { scope: { customerId: 'fixture', assetId: 'well', taskId: 'task', employeeId: 'research' }, revision: 'r1' },
    correlation: { runId: 'fixture', traceId: 'a'.repeat(32) }, observationFile: path.join(root, 'observation.json') }),
  (error) => error.message === 'installed_http_launcher_failed' && !error.message.includes('PRIVATE_CREDENTIAL'));
});

test('the authoring HTTP fixture refuses undeclared configuration and relative launcher paths before starting a process', async () => {
  await assert.rejects(startHttpPeer({ unit: 'research', launcher: 'relative.mjs', configurationEnv: 'RESEARCH_HTTP_CONFIG_FILE',
    bindingKey: 'researchConfigFile' }));
  await assert.rejects(startHttpPeer({ unit: '../foreign', configurationEnv: 'RESEARCH_HTTP_CONFIG_FILE' }));
});
