import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { loadUnitInventory, planWorkspaceTests } from './ci-units.mjs';
import { inspectEnvironmentImpact } from './ci-impact.mjs';

export function discoverWorkspacePackages(repoRoot, execute = execFileSync) {
  const listed = JSON.parse(execute('pnpm', ['--recursive', 'list', '--depth', '-1', '--json'],
    { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  if (!Array.isArray(listed) || !listed.length) throw new Error('invalid_workspace_discovery');
  return listed.map((item) => {
    if (typeof item.path !== 'string' || !path.isAbsolute(item.path)) throw new Error('invalid_workspace_path');
    const dir = path.relative(repoRoot, item.path) || '.';
    if (dir.startsWith('..') || path.isAbsolute(dir)) throw new Error('foreign_workspace_path');
    const manifest = JSON.parse(readFileSync(path.join(repoRoot, dir, 'package.json'), 'utf8'));
    if (item.name !== manifest.name) throw new Error('workspace_manifest_mismatch');
    return { dir, name: manifest.name, testScript: manifest.scripts?.test ?? null };
  });
}

export function runWorkspaceTests({ repoRoot = process.cwd(), env = process.env, output, execute = execFileSync, write = console.log } = {}) {
  // Reuse the exact selector locally so this job can start without waiting for impact.
  const plan = inspectEnvironmentImpact({ repoRoot, env });
  const ownership = planWorkspaceTests({ inventory: loadUnitInventory(repoRoot), packages: discoverWorkspacePackages(repoRoot, execute), selectedUnits: plan.units });
  const results = ownership.run.map((item) => {
    write(`Running complete workspace suite: ${item.dir}`);
    try {
      execute('pnpm', ['--dir', item.dir, 'test'], { cwd: repoRoot, stdio: 'inherit' });
      return { ...item, result: 'success' };
    } catch { return { ...item, result: 'failure' }; }
  });
  const report = { kind: 'shaleyeah.workspace-tests/v1', codeRevision: plan.codeRevision, plan,
    passed: results.every((item) => item.result === 'success'),
    results, delegated: ownership.delegated, notApplicable: ownership.notApplicable };
  if (output) {
    mkdirSync(path.dirname(output), { recursive: true });
    writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
  }
  write(`Workspace suites: ${results.length}; delegated to required owning jobs: ${report.delegated.length}`);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { output: { type: 'string' } } });
    const report = runWorkspaceTests({ output: values.output });
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `plan=${JSON.stringify(report.plan)}\n`);
    if (!report.passed) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
