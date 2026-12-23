import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadUnitInventory, planWorkspaceTests } from './ci-units.mjs';
import { rolesIn } from './ci-impact.mjs';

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

/** Every suite that no role's own job runs. `CI_CHECKS` names the roles that the change can affect. */
export function runWorkspaceTests({ repoRoot = process.cwd(), env = process.env, execute = execFileSync, write = console.log } = {}) {
  const { run, delegated } = planWorkspaceTests({ inventory: loadUnitInventory(repoRoot),
    packages: discoverWorkspacePackages(repoRoot, execute), selected: rolesIn(env.CI_CHECKS) });
  const failed = run.filter(({ dir }) => {
    write(`Running the whole suite of ${dir}`);
    try { execute('pnpm', ['--dir', dir, 'test'], { cwd: repoRoot, stdio: 'inherit' }); return false; }
    catch { return true; }
  }).map(({ dir }) => dir);
  write(`${run.length} suites here, ${delegated.length} in the jobs of their roles. Failed: ${failed.join(', ') || 'none'}.`);
  return { run: run.map(({ dir }) => dir), delegated: delegated.map(({ dir }) => dir), failed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { if (runWorkspaceTests().failed.length) process.exitCode = 1; }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
