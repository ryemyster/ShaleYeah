import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('the workspace runs the shared suites, leaves the others to their roles, and reports a failure', async () => {
  const { runWorkspaceTests } = await import('../ci-workspace-tests.mjs');
  const run = (checks, failing) => {
    const calls = [];
    const execute = (bin, args) => {
      if (args.includes('list')) return JSON.stringify(listed);
      calls.push(args.join(' '));
      if (args[1] === failing) throw new Error('fixture suite failure');
      return '';
    };
    return { ...runWorkspaceTests({ repoRoot: root, env: { CI_CHECKS: checks }, execute, write: () => {} }), calls };
  };
  const everything = run(undefined);
  assert.deepEqual(everything.calls, ['sdk', 'contracts', 'connectors', 'servers/geowiz'].map((dir) => `--dir ${dir} test`));
  assert.equal(everything.delegated.length, 13);
  assert.deepEqual(run(',,').calls.length, 3, 'Geowiz only when the change can affect it');
  assert.deepEqual(run(',legal,').delegated, ['servers/legal']);
  const broken = run(',geologist,', 'sdk');
  assert.deepEqual([broken.failed, broken.calls.length], [['sdk'], 4], 'the other suites still run');
  assert.throws(() => run('legal'), /invalid_role_list/);
});
