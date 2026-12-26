/** Installs npm packages outside the workspace with exactly the versions of `pnpm-lock.yaml`.
 *
 * `npm install` alone picks the newest matching version of every indirect library. A version that somebody published a
 * minute ago then decides whether the CI passes (#1219). By hand: node scripts/locked-npm.mjs DIRECTORY [ARCHIVE...],
 * in the package whose locked versions count. */
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const own = (version) => /^(?:link|file|workspace):/.test(version);

/** The `overrides` for npm: every library in these outputs of `pnpm list`, direct or indirect, with its version. A library
 * that is locked in two versions is pinned below each library that uses it. */
export function overridesIn(...trees) {
  const uses = new Map();
  const visit = (node, parent) => {
    for (const [name, library] of Object.entries({ ...node.dependencies, ...node.optionalDependencies, ...node.devDependencies })) {
      const linked = own(library.version);
      if (!linked) {
        if (!uses.has(name)) uses.set(name, new Map());
        uses.get(name).set(library.version, (uses.get(name).get(library.version) ?? new Set()).add(parent));
      }
      visit(library, linked ? undefined : name);
    }
  };
  for (const tree of trees) visit(tree);
  if (!uses.size) throw new Error('No locked library found');
  const overrides = {};
  for (const [name, versions] of uses) if (versions.size === 1) [overrides[name]] = versions.keys();
  for (const [name, versions] of uses) if (versions.size > 1) for (const [version, parents] of versions) for (const parent of parents) {
    const pinned = typeof overrides[parent] === 'string' ? { '.': overrides[parent] } : overrides[parent];
    // Without one clear parent, a pin would be wrong for somebody.
    if (!pinned || (pinned[name] ?? version) !== version) throw new Error(`${name} is locked in several versions: ${[...versions.keys()].join(', ')}`);
    overrides[parent] = { ...pinned, [name]: version };
  }
  return overrides;
}

/** The manifest with every library pinned. npm wants a direct library and its override to be the same. */
export function lockedManifest(manifest, overrides) {
  const pin = (libraries) => Object.fromEntries(Object.entries(libraries).map(([name, version]) => {
    if (own(version)) return [name, version];
    const locked = overrides[name]?.['.'] ?? overrides[name];
    if (typeof locked !== 'string') throw new Error(`${name} is not in the lock file`);
    return [name, locked];
  }));
  const pinned = Object.fromEntries(['dependencies', 'devDependencies'].filter((kind) => manifest[kind]).map((kind) => [kind, pin(manifest[kind])]));
  return { ...manifest, ...pinned, overrides };
}

/** Installs what `directory/package.json` names, and the archives. `lockedBy` is the workspace package whose versions count.
 * Its development tools count only when they are installed too: `pnpm` keeps those of our other packages out of both lists. */
export async function installLocked({ run, lockedBy, directory, archives = [], development = true }) {
  const { name } = JSON.parse(await readFile(path.join(lockedBy, 'package.json'), 'utf8'));
  const list = async (kind) => {
    // Without the filter, the first answer is the workspace itself.
    const [tree] = JSON.parse(await run('pnpm', ['--filter', name, 'list', kind, '--depth', 'Infinity', '--json'], lockedBy));
    if (tree?.name !== name) throw new Error(`${name} is not in the workspace`);
    return tree;
  };
  const trees = [await list('--prod'), ...(development ? [await list('--dev')] : [])];
  const file = path.join(directory, 'package.json');
  const manifest = JSON.parse(await readFile(file, 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return '{ "private": true }';
  }));
  await writeFile(file, `${JSON.stringify(lockedManifest(manifest, overridesIn(...trees)), null, '\t')}\n`);
  await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', ...archives], directory);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [directory, ...archives] = process.argv.slice(2).map((name) => path.resolve(name));
  const run = async (command, args, cwd) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  try { await installLocked({ run, lockedBy: process.cwd(), directory, archives, development: false }); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
