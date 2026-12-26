import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { installLocked, lockedManifest, overridesIn } from '../locked-npm.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

const library = (version, dependencies) => ({ version, dependencies });

test('direct and indirect libraries are found in every list, through our own packages', () => {
  const production = { dependencies: { '@shaleyeah/sdk': { version: 'link:../../sdk', dependencies: { client: library('2.6.0', { parser: library('3.1.0') }) } } } };
  assert.deepEqual(overridesIn(production, { devDependencies: { tsx: library('4.23.16') } }), { client: '2.6.0', parser: '3.1.0', tsx: '4.23.16' });
  assert.throws(() => overridesIn({}), /No locked library/);
});

test('a library in two versions is pinned for each parent, and without one clear parent the check stops', () => {
  const tree = { dependencies: { a: library('1.0.0', { buffer: library('5.2.1') }), b: library('2.0.0', { buffer: library('5.1.2') }) } };
  assert.deepEqual(overridesIn(tree), { a: { '.': '1.0.0', buffer: '5.2.1' }, b: { '.': '2.0.0', buffer: '5.1.2' } });
  assert.equal(lockedManifest({ dependencies: { a: '^1.0.0' } }, overridesIn(tree)).dependencies.a, '1.0.0');
  for (const dependencies of [{ buffer: library('6.0.0'), ...tree.dependencies }, { '@shaleyeah/sdk': { version: 'link:../sdk', dependencies: { buffer: library('6.0.0') } }, ...tree.dependencies }])
    assert.throws(() => overridesIn({ dependencies }), /buffer is locked in several versions/);
});

test('direct and indirect libraries are pinned, and the packed archives stay as they are', () => {
  const versions = { zod: '4.6.7', parser: '3.1.0', tsx: '4.23.16' };
  const manifest = { name: 'x', dependencies: { zod: '^4.0.0', '@shaleyeah/sdk': 'file:vendor/sdk.tgz' }, devDependencies: { tsx: '^4.0.0' } };
  assert.deepEqual(lockedManifest(manifest, versions), { name: 'x', overrides: versions,
    dependencies: { zod: '4.6.7', '@shaleyeah/sdk': 'file:vendor/sdk.tgz' }, devDependencies: { tsx: '4.23.16' } });
  assert.deepEqual(lockedManifest({ private: true }, versions), { private: true, overrides: versions });
  assert.throws(() => lockedManifest({ dependencies: { unknown: '^1.0.0' } }, versions), /unknown is not in the lock file/);
});

test('an install writes the pins first, and uses the real lock file', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ci-locked-npm-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, 'package.json'), JSON.stringify({ private: true, dependencies: { zod: '^4.0.0' } }));
  const calls = [];
  const run = async (command, args, cwd) => {
    if (command === 'pnpm') return execFileSync(command, args, { cwd, encoding: 'utf8' });
    calls.push({ command, args, cwd, manifest: JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')) });
    return '';
  };
  await installLocked({ run, lockedBy: path.join(root, 'servers/market'), directory, archives: ['../sdk.tgz'] });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args, ['install', '--ignore-scripts', '--no-audit', '--no-fund', '../sdk.tgz']);
  const { dependencies, overrides } = calls[0].manifest;
  assert.equal(dependencies.zod, overrides.zod);
  // The library whose new version broke eleven jobs on 26 December 2026.
  assert.match(await readFile(path.join(root, 'pnpm-lock.yaml'), 'utf8'), new RegExp(`\\n  eventsource-parser@${overrides['eventsource-parser'].replaceAll('.', '\\.')}:`));
});

test('a folder without a manifest gets one, and an unreadable manifest is an error', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ci-locked-npm-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const lockedBy = path.join(root, 'contracts'), file = path.join(directory, 'package.json');
  const run = async (command, args, cwd) => command === 'pnpm' ? execFileSync(command, args, { cwd, encoding: 'utf8' }) : '';
  await installLocked({ run, lockedBy, directory, development: false });
  const { overrides, ...rest } = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(rest, { private: true });
  assert.ok(overrides.ajv);
  await writeFile(file, '{broken');
  await assert.rejects(installLocked({ run, lockedBy, directory, development: false }), SyntaxError);
  assert.equal(await readFile(file, 'utf8'), '{broken');
});

test('no isolation check installs from npm without the lock file', () => {
  const files = execFileSync('git', ['ls-files', 'scripts/*.mjs', 'servers/*/scripts/*', 'contracts/scripts/*', 'connectors/scripts/*', 'sdk/scripts/*', 'evaluations/scripts/*'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
  const offenders = files.filter((file) => file !== 'scripts/locked-npm.mjs').filter((file) => {
    const text = execFileSync('git', ['show', `:${file}`], { cwd: root, encoding: 'utf8' });
    return /"npm",\s*\[\s*"install"|\bnpm install\b/.test(text);
  });
  assert.deepEqual(offenders, []);
});
