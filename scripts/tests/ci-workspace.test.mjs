import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { EMPLOYEE_UNITS } from '../ci-units.mjs';
const root = process.cwd();
const dirs = ['sdk', 'contracts', 'connectors', 'orchestrator', ...EMPLOYEE_UNITS.map((unit) => unit.serverDir)];
const listed = dirs.map((dir) => ({ path: path.join(root, dir), name: JSON.parse(readFileSync(path.join(root, dir, 'package.json'), 'utf8')).name }));

test('pnpm workspace discovery validates every actual package and rejects missing, foreign or malformed entries', async () => {
  const { discoverWorkspacePackages } = await import('../ci-workspace-tests.mjs');
  const execute = () => JSON.stringify(listed);
  assert.equal(discoverWorkspacePackages(root, execute).length, 18);
  for (const value of ['{}', 'invalid', JSON.stringify([{ path: '/outside', name: 'foreign' }]),
    JSON.stringify([{ ...listed[0], name: 'foreign' }])]) {
    assert.throws(() => discoverWorkspacePackages(root, () => value));
  }
});

test('workspace runner executes retained full suites and records delegated owners without rerunning them', async (t) => {
  const { runWorkspaceTests } = await import('../ci-workspace-tests.mjs');
  const directory = mkdtempSync(path.join(tmpdir(), 'ci-workspace-run-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const failed of [null, 'sdk']) {
    const calls = [], output = path.join(directory, `${failed ?? 'pass'}.json`);
    const execute = (bin, args) => {
      calls.push([bin, ...args]);
      if (args.includes('list')) return JSON.stringify(listed);
      if (args[1] === failed) throw new Error('fixture suite failure');
      return '';
    };
    const report = runWorkspaceTests({ repoRoot: root, env: {}, output, execute, write: () => {} });
    assert.equal(report.passed, !failed);
    assert.equal(report.delegated.length, 13);
    assert.deepEqual(calls.slice(1).map((call) => call.slice(1)), ['sdk', 'contracts', 'connectors', 'servers/geowiz'].map((dir) => ['--dir', dir, 'test']));
    assert.equal(JSON.parse(readFileSync(output, 'utf8')).passed, !failed);
  }
});

test('workspace CLI publishes its exact delegation plan and exits nonzero on a retained suite failure', async (t) => {
  const { execFileSync, spawnSync } = await import('node:child_process');
  const { chmodSync, mkdirSync, writeFileSync } = await import('node:fs');
  const directory = mkdtempSync(path.join(tmpdir(), 'ci-workspace-cli-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const bin = path.join(directory, 'bin'); mkdirSync(bin);
  const command = path.join(bin, 'pnpm');
  const listing = path.join(directory, 'listing.json'); writeFileSync(listing, JSON.stringify(listed));
  writeFileSync(command, '#!/usr/bin/env node\nconst fs=require("node:fs"); const args=process.argv.slice(2); if(args.includes("list"))process.stdout.write(fs.readFileSync(process.env.TEST_WORKSPACE_LISTING)); else if(args[1]===process.env.TEST_FAILED_SUITE)process.exitCode=7;\n');
  chmodSync(command, 0o755);
  const actual = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  for (const failed of ['', 'sdk']) {
    const output = path.join(directory, `${failed || 'pass'}.json`), githubOutput = `${output}.outputs`;
    const result = spawnSync(process.execPath, ['scripts/ci-workspace-tests.mjs', '--output', output], {
      cwd: root, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`,
        TEST_WORKSPACE_LISTING: listing, TEST_FAILED_SUITE: failed, GITHUB_SHA: actual,
        GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_EVENT_PATH: `${directory}/absent`, GITHUB_OUTPUT: githubOutput },
    });
    assert.equal(result.status, failed ? 1 : 0, result.stderr);
    const report = JSON.parse(readFileSync(output, 'utf8'));
    assert.equal(report.passed, !failed);
    assert.equal(readFileSync(githubOutput, 'utf8').trim(), `plan=${JSON.stringify(report.plan)}`);
  }
});
