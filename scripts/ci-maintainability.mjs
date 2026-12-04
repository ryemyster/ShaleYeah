#!/usr/bin/env node
/**
 * Maintainability gate (#984): keeps code easy to change as agents are hardened.
 *
 * Three checks, each measured against what already exists, so old code never blocks a
 * change but new code cannot make things worse:
 *
 *   check        Function complexity in every package, compared with that package's
 *                committed maintainability-baseline.json. TypeScript: Biome
 *                noExcessiveCognitiveComplexity. Python: Ruff C901 (mccabe) and the
 *                too-many returns/branches/arguments/statements rules (PLR0911/12/13/15).
 *                Limits live in each package's biome.json / pyproject.toml.
 *   guard <ref>  The usual ways to loosen the gate, compared with <ref>, need a maintainer's
 *                approval (PR label `maintainability-approved`): baseline growth, new
 *                `any` exemptions, raised limits, suppression comments, changed lint
 *                scope or ignores, and wider copy-paste settings. docs/ci.md lists them.
 *   duplication <ref>
 *                Copy-paste blocks (jscpd, settings in .jscpd.json) that are new compared
 *                with <ref>. Copied business or security logic should move to a shared
 *                package instead.
 *
 * Explicit `any` itself is a Biome error in every package (`pnpm lint`); the two SDK
 * interop files and a few existing test files are listed as per-file exemptions.
 *
 *   node scripts/ci-maintainability.mjs check [package...]
 *   node scripts/ci-maintainability.mjs update [--record] [package...]
 *   node scripts/ci-maintainability.mjs guard <base-ref>
 *   node scripts/ci-maintainability.mjs duplication <base-ref>
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BASELINE = 'maintainability-baseline.json';
export const APPROVAL_LABEL = 'maintainability-approved';
// One pinned Ruff for every package, so a baseline never shifts because of a tool upgrade.
export const RUFF_VERSION = '0.15.21';
const RUFF_RULES = ['C901', 'PLR0911', 'PLR0912', 'PLR0913', 'PLR0915'];
const COMPLEXITY = 'complexity/noExcessiveCognitiveComplexity';
const quiet = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 };
const exec = (command, args, options) => execFileSync(command, args, { ...quiet, ...options });

// A package is any directory with its own Biome or Ruff configuration.
export function discoverPackages(root, run = exec) {
  const files = run('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*biome.json', '*pyproject.toml'], { cwd: root });
  const packages = new Map();
  for (const file of files.split('\n').filter(Boolean)) {
    const dir = path.dirname(file);
    const entry = packages.get(dir) ?? { dir, biome: false, ruff: false };
    if (file.endsWith('biome.json')) entry.biome = true;
    else if (readFileSync(path.join(root, file), 'utf8').includes('[tool.ruff')) entry.ruff = true;
    packages.set(dir, entry);
  }
  return [...packages.values()].filter((entry) => entry.biome || entry.ruff).sort((a, b) => a.dir.localeCompare(b.dir));
}

// A stable name for the function a linter points at, so a baseline entry survives edits
// that only move it. Named functions use their name. Anonymous ones (arrow callbacks) use
// the nearest label before them: the variable or property they are assigned to, the test
// title, or the call they are passed to, looking back up to ten lines for multi-line
// calls. Only when none is found does the line number serve.
export function symbolAt(text, line, column) {
  const lines = text.split('\n');
  const source = lines[line - 1] ?? '';
  const named = /^[A-Za-z_$][\w$]*/.exec(source.slice(column - 1));
  if (named && !['async', 'function'].includes(named[0])) return named[0];
  for (let back = 0; back <= 10 && line - 1 - back >= 0; back++) {
    const label = labelIn(back === 0 ? source.slice(0, column - 1) : (lines[line - 1 - back] ?? ''));
    if (label) return label;
  }
  return `line-${line}`;
}

// The last label in a line of code: `name =` / `name:` before a function, a test title, or a call.
function labelIn(code) {
  const patterns = [
    [/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=/g, (m) => m[1]],
    [/([A-Za-z_$][\w$]*)\s*:\s*(?:async\s*)?(?:function\b|\()/g, (m) => m[1]],
    [/([A-Za-z_$][\w$.]*)\(\s*(['"`])((?:(?!\2).){1,60})\2/g, (m) => `${m[1]}("${m[3]}")`],
    [/([A-Za-z_$][\w$.]*)\(/g, (m) => `${m[1]}(…)`],
  ];
  let best = null;
  for (const [pattern, label] of patterns)
    for (const match of code.matchAll(pattern))
      if (!['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'async'].includes(match[1]) && (!best || match.index > best.index))
        best = { index: match.index, label: label(match) };
  return best?.label ?? null;
}

// Reads a file, or returns null when it does not exist. Reading directly (rather than
// checking first) avoids a check-then-read race.
export function readIfPresent(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

const key = (entry) => `${entry.file}\u0000${entry.rule}\u0000${entry.symbol}`;

// Functions that share a name in one file (two `__init__` methods, two `.map(…)` callbacks)
// are numbered in source order, so each keeps its own baseline entry.
function numbered(findings) {
  const seen = new Map();
  return findings
    .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
    .map(({ line: _line, ...entry }) => {
      const count = (seen.get(key(entry)) ?? 0) + 1;
      seen.set(key(entry), count);
      return count === 1 ? entry : { ...entry, symbol: `${entry.symbol}#${count}` };
    });
}

// Biome: "Excessive complexity of 17 detected (max: 15)." Ruff: "... (12 > 10)".
export function scoreOf(message) {
  const value = /(\d+)\s*(?:>|detected)/.exec(message);
  return value ? Number(value[1]) : 1;
}

export function biomeFindings(root, dir, biome, run = exec) {
  const cwd = path.join(root, dir);
  const output = run(biome, ['lint', `--only=${COMPLEXITY}`, '--reporter=json', '--max-diagnostics=none', '.'], { cwd });
  return JSON.parse(output).diagnostics
    .filter((item) => item.category === `lint/${COMPLEXITY}`)
    .map((item) => ({
      file: item.location.path,
      rule: 'noExcessiveCognitiveComplexity',
      symbol: symbolAt(readFileSync(path.join(cwd, item.location.path), 'utf8'), item.location.start.line, item.location.start.column),
      score: scoreOf(item.message),
      line: item.location.start.line,
    }));
}

// Each package's pyproject supplies the limits ([tool.ruff.lint.mccabe], [tool.ruff.lint.pylint]).
export function ruffFindings(root, dir, run = exec) {
  // Ruff reports resolved paths; resolve the package too (for example macOS /var -> /private/var).
  const cwd = realpathSync(path.join(root, dir));
  const args = ['tool', 'run', `ruff@${RUFF_VERSION}`, 'check', '.', '--select', RUFF_RULES.join(','), '--output-format', 'json', '--exit-zero'];
  return JSON.parse(run('uv', args, { cwd })).map((item) => ({
    file: path.relative(cwd, item.filename),
    rule: item.code,
    symbol: symbolAt(readFileSync(item.filename, 'utf8'), item.location.row, item.location.column),
    score: scoreOf(item.message),
    line: item.location.row,
  }));
}

export function measure(root, packages, tools, run = exec) {
  return new Map(packages.map((entry) => [entry.dir, numbered([
    ...(entry.biome ? biomeFindings(root, entry.dir, tools.biome, run) : []),
    ...(entry.ruff ? ruffFindings(root, entry.dir, run) : []),
  ])]));
}

// A regression is a new entry or a higher score; an improvement is a lower or removed one.
export function compare(baseline, measured) {
  const recorded = new Map(baseline.map((entry) => [key(entry), entry]));
  const current = new Map(measured.map((entry) => [key(entry), entry]));
  const regressions = measured.flatMap((entry) => {
    const previous = recorded.get(key(entry));
    if (!previous) return [{ ...entry, previous: null }];
    return entry.score > previous.score ? [{ ...entry, previous: previous.score }] : [];
  });
  const improvements = baseline.filter((entry) => (current.get(key(entry))?.score ?? 0) < entry.score);
  return { regressions, improvements };
}

const describe = (dir, entry) =>
  `${dir}/${entry.file}: ${entry.symbol} ${entry.rule} score ${entry.score} (${entry.previous === null ? 'new' : `baseline ${entry.previous}`})`;

// Files where Biome's noExplicitAny does not fail lint, from the top level ("**") or
// overrides. Only "error" fails `pnpm lint`; "warn", "info" and "off" all let `any` through.
export function anyExemptions(biomeJson) {
  const config = JSON.parse(biomeJson);
  const level = (rules) => {
    const rule = rules?.suspicious?.noExplicitAny;
    return typeof rule === 'object' && rule !== null ? rule.level : rule;
  };
  const files = level(config.linter?.rules) === 'error' ? [] : ['**'];
  for (const override of config.overrides ?? []) {
    const value = level(override.linter?.rules);
    if (value !== undefined && value !== 'error') files.push(...(override.includes ?? []));
  }
  return [...new Set(files)].sort();
}

function readAt(root, ref, file, run) {
  try {
    return run('git', ['show', `${ref}:${file}`], { cwd: root });
  } catch {
    return null;
  }
}

const baselineEntries = (text) => (text ? JSON.parse(text).entries : []);

// When the base has no baselines at all, this change is the gate's first recording of
// existing code (a bootstrap), not growth. After that, a new package's first baseline
// counts as growth like any other.
export function guard(root, base, packages, run = exec) {
  const growth = [];
  const before = new Map(packages.map(({ dir }) => [dir, readAt(root, base, path.join(dir, BASELINE), run)]));
  const bootstrap = [...before.values()].every((text) => text === null);
  for (const { dir, biome } of packages) {
    const file = path.join(root, dir, BASELINE);
    const head = readIfPresent(file);
    if (!bootstrap)
      growth.push(...compare(baselineEntries(before.get(dir)), baselineEntries(head)).regressions.map((entry) => describe(dir, entry)));
    growth.push(...loosenedLimits(root, base, dir, run), ...addedSuppressions(root, base, dir, run), ...changedScope(root, base, dir, run));
    if (!biome) continue;
    const config = path.join(dir, 'biome.json');
    const previous = new Set(anyExemptions(readAt(root, base, config, run) ?? '{}'));
    // A blanket exemption ("**") already covered every file, so naming fewer files narrows it.
    if (previous.has('**')) continue;
    for (const added of anyExemptions(readFileSync(path.join(root, config), 'utf8')).filter((name) => !previous.has(name)))
      growth.push(`${dir}: explicit any exemption added: ${added}`);
  }
  // A package that had a baseline but lost its Biome/Ruff configuration has left the gate.
  const checked = new Set(packages.map(({ dir }) => dir));
  const gatedAtBase = run('git', ['ls-tree', '-r', '--name-only', base], { cwd: root }).split('\n')
    .filter((file) => path.basename(file) === BASELINE).map((file) => path.dirname(file));
  growth.push(...gatedAtBase.filter((dir) => !checked.has(dir)).map((dir) => `${dir}: package no longer checked by the gate`));
  growth.push(...widenedDuplication(root, base, run));
  return { growth, bootstrap };
}

// Raising a limit or switching a rule off loosens the gate just like growing a baseline.
const RUFF_LIMITS = ['max-complexity', 'max-args', 'max-branches', 'max-returns', 'max-statements'];
function limitsIn(biomeText, ruffText) {
  const limits = {};
  const rule = biomeText ? JSON.parse(biomeText).linter?.rules?.complexity?.noExcessiveCognitiveComplexity : undefined;
  if (rule !== undefined) {
    limits.level = typeof rule === 'string' ? rule : (rule.level ?? 'on');
    limits.maxAllowedComplexity = (typeof rule === 'object' && rule.options?.maxAllowedComplexity) || 15;
  }
  for (const name of RUFF_LIMITS) {
    const value = ruffText && new RegExp(`^${name}\\s*=\\s*(\\d+)`, 'm').exec(ruffText);
    if (value) limits[name] = Number(value[1]);
  }
  return limits;
}

function loosenedLimits(root, base, dir, run) {
  const current = (name) => readIfPresent(path.join(root, dir, name));
  const before = limitsIn(readAt(root, base, path.join(dir, 'biome.json'), run), readAt(root, base, path.join(dir, 'pyproject.toml'), run));
  const after = limitsIn(current('biome.json'), current('pyproject.toml'));
  return Object.entries(before).flatMap(([name, was]) => {
    const now = after[name];
    const looser = name === 'level' ? now === 'off' && was !== 'off' : now === undefined || now > was;
    return looser ? [`${dir}: complexity limit ${name} raised from ${was} to ${now ?? 'unset'}`] : [];
  });
}

// Inline suppressions hide a function from the gate, so adding one needs approval too.
// Rule-specific, rule-group (`lint/complexity`), whole-linter and bare `# noqa` comments all count.
const SUPPRESSION = [
  'biome-ignore[a-z-]* lint(/complexity|/suspicious)?(:| |$)',
  'biome-ignore.*(noExcessiveCognitiveComplexity|noExplicitAny)',
  'noqa($|[^:])',
  'noqa:.*(C901|PLR091[1235])',
].join('|');
function suppressions(root, ref, dir, run) {
  // Case-insensitive: Ruff honours `# NOQA` as well as `# noqa`.
  const args = ref ? ['grep', '-c', '-i', '-E', SUPPRESSION, ref, '--', dir] : ['grep', '-c', '-i', '-E', '--untracked', SUPPRESSION, '--', dir];
  try {
    return run('git', args, { cwd: root }).split('\n').filter(Boolean).reduce((sum, line) => sum + Number(line.split(':').at(-1)), 0);
  } catch {
    return 0; // git grep exits 1 when nothing matches
  }
}

function addedSuppressions(root, base, dir, run) {
  const added = suppressions(root, null, dir, run) - suppressions(root, base, dir, run);
  return added > 0 ? [`${dir}: suppression comments added: ${added}`] : [];
}

// Which files a linter reads and which findings it ignores decide what the gate can see, so
// any change there needs approval. Limits (checked above) and explicit-any exemptions
// (anyExemptions) are left out, because they have their own shrink-only checks.
const anyOnly = (override) =>
  Object.keys(override).every((name) => ['includes', 'linter'].includes(name)) &&
  JSON.stringify(override.linter) === JSON.stringify({ rules: { suspicious: { noExplicitAny: 'off' } } });
const SCOPE = {
  // Everything in biome.json can change what Biome reads (files, linter.includes, vcs ignore
  // files, extends, overrides ...) except the rules, which are compared by value, and keys
  // that only affect formatting or the schema link.
  'biome.json': (text) => {
    const { $schema: _schema, formatter: _formatter, assist: _assist, linter = {}, overrides = [], ...rest } = JSON.parse(text);
    const { rules: _rules, ...linterRest } = linter;
    return JSON.stringify({ ...rest, linter: linterRest, overrides: overrides.filter((item) => !anyOnly(item)) });
  },
  'pyproject.toml': (text) => {
    let table = '';
    return text.split('\n').filter((line) => {
      if (/^\s*\[/.test(line)) table = line.trim();
      // The mccabe/pylint tables hold the limits, which loosenedLimits compares by value.
      const limitsTable = ['[tool.ruff.lint.mccabe]', '[tool.ruff.lint.pylint]'].includes(table);
      return table.startsWith('[tool.ruff') && !limitsTable && !/^\s*(#|$)/.test(line);
    }).join('\n');
  },
};
const RUFF_CONFIGS = ['ruff.toml', '.ruff.toml'];

// Files in a package at a ref, or (ref null) in the working tree including new files.
function filesIn(root, ref, dir, run) {
  const args = ref ? ['ls-tree', '-r', '--name-only', ref, '--', dir] : ['ls-files', '--cached', '--others', '--exclude-standard', '--', dir];
  return run('git', args, { cwd: root }).split('\n').filter(Boolean).map((file) => path.relative(dir, file));
}

function changedScope(root, base, dir, run) {
  // A ruff.toml anywhere in the package overrides pyproject for the files below it.
  const ruffConfigs = (ref) => filesIn(root, ref, dir, run).filter((file) => RUFF_CONFIGS.includes(path.basename(file)));
  const names = [...new Set(['biome.json', 'pyproject.toml', ...ruffConfigs(base), ...ruffConfigs(null)])];
  return names.flatMap((name) => {
    const scope = SCOPE[name] ?? ((text) => text);
    const file = path.join(root, dir, name);
    const before = readAt(root, base, path.join(dir, name), run);
    const after = readIfPresent(file);
    const same = before === after || (before !== null && after !== null && scope(before) === scope(after));
    return same ? [] : [`${dir}: lint scope or ignore settings changed in ${name}`];
  });
}

// Copy-paste settings may only get stricter: smaller blocks, fewer ignores, more paths.
function widenedDuplication(root, base, run) {
  const before = readAt(root, base, '.jscpd.json', run);
  const after = readIfPresent(path.join(root, '.jscpd.json'));
  if (!before || !after) return [];
  const was = JSON.parse(before);
  const now = JSON.parse(after);
  const added = (a = [], b = []) => b.filter((item) => !a.includes(item));
  return [
    ...['minLines', 'minTokens'].filter((name) => (now[name] ?? Infinity) > was[name]).map((name) => `.jscpd.json: ${name} raised from ${was[name]} to ${now[name]}`),
    ...added(was.ignore, now.ignore).map((item) => `.jscpd.json: ignore added: ${item}`),
    ...added(now.path, was.path).map((item) => `.jscpd.json: path removed: ${item}`),
    ...added(now.format, was.format).map((item) => `.jscpd.json: format removed: ${item}`),
  ];
}

// In CI only a live PR label approves growth, so re-running a job after labelling works and a
// workflow variable cannot approve. Locally a maintainer may set MAINTAINABILITY_APPROVED=true.
export function approved(env, run = exec) {
  // GitHub passes an empty value outside pull requests.
  if (!env.MAINTAINABILITY_PR) return env.MAINTAINABILITY_APPROVED === 'true';
  if (!/^[1-9]\d*$/.test(env.MAINTAINABILITY_PR)) throw new Error('MAINTAINABILITY_PR must be a PR number.');
  const pr = JSON.parse(run('gh', ['pr', 'view', env.MAINTAINABILITY_PR, '--json', 'labels'], {}));
  return pr.labels.some((label) => label.name === APPROVAL_LABEL);
}

export function duplication(root, base, tools, run = exec) {
  const output = mkdtempSync(path.join(realpathSync(tmpdir()), 'jscpd-'));
  try {
    const args = ['--no-tips', '--reporters', 'console,json', '--output', output, '--baseline-from-ref', base];
    const text = run(tools.jscpd, args, { cwd: root, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
    const report = JSON.parse(readFileSync(path.join(output, 'jscpd-report.json'), 'utf8'));
    return { newClones: report.statistics.total.newClones ?? 0, output: newCloneBlocks(text) };
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
}

// The console report lists every clone; keep only the blocks jscpd marks [NEW], which name
// both copies, so the CI log points straight at what the change added.
export function newCloneBlocks(text) {
  const lines = text.replace(/\x1b\[[0-9;]*m/g, '').split('\n');
  const kept = [];
  let keep = false;
  for (const line of lines) {
    if (line.startsWith('Clone found')) keep = line.includes('[NEW]');
    else if (!/^\s/.test(line)) keep = false;
    if (keep) kept.push(line);
  }
  return kept.join('\n');
}

const defaultTools = (root) => ({ biome: path.join(root, 'node_modules/.bin/biome'), jscpd: path.join(root, 'node_modules/.bin/jscpd') });

export function main(argv, { root, env, log, error, tools = defaultTools(root), run = exec }) {
  const [command, ...rest] = argv;
  if (command === 'guard' || command === 'duplication') {
    if (!rest[0]) return usage(error);
    if (command === 'guard') {
      const { growth, bootstrap } = guard(root, rest[0], discoverPackages(root, run), run);
      if (bootstrap) log(`First maintainability baselines compared with ${rest[0]}: recorded, not growth.`);
      if (!growth.length) return 0;
      const ok = approved(env, run);
      for (const line of growth) (ok ? log : error)(`${ok ? 'approved' : '✖'} baseline growth: ${line}`);
      if (!ok) error(`These changes loosen the maintainability gate. A maintainer approves them with the "${APPROVAL_LABEL}" PR label (docs/ci.md#maintainability-gate).`);
      return ok ? 0 : 1;
    }
    const { newClones, output } = duplication(root, rest[0], tools, run);
    if (!newClones) return 0;
    const ok = approved(env, run);
    (ok ? log : error)(output);
    (ok ? log : error)(`${newClones} new copy-paste block(s) compared with ${rest[0]}.${ok ? ' Approved.' : ' Move shared logic into a shared package or approve with the PR label.'}`);
    return ok ? 0 : 1;
  }
  if (command !== 'check' && command !== 'update') return usage(error);
  const record = rest.includes('--record');
  const wanted = rest.filter((arg) => !arg.startsWith('--'));
  const all = discoverPackages(root, run);
  const packages = wanted.length ? all.filter((entry) => wanted.includes(entry.dir)) : all;
  if (packages.length !== (wanted.length || all.length)) return usage(error);
  let failed = false;
  for (const [dir, entries] of measure(root, packages, tools, run)) {
    const file = path.join(root, dir, BASELINE);
    const { regressions, improvements } = compare(baselineEntries(readIfPresent(file)), entries);
    for (const entry of regressions) error(`✖ ${describe(dir, entry)}`);
    // Tabs match Biome's JSON formatting, which every TypeScript package's lint checks.
    if (command === 'update' && (record || !regressions.length)) writeFileSync(file, `${JSON.stringify({ entries }, null, '\t')}\n`);
    else if (regressions.length) failed = true;
    else if (improvements.length) log(`↓ ${dir}: ${improvements.length} improved; run "pnpm maintainability:update" to shrink the baseline.`);
  }
  if (failed) error('New or more complex functions. Split them into smaller functions (see docs/ci.md), or record with --record and get maintainer approval.');
  return failed ? 1 : 0;
}

function usage(error) {
  error('Usage: ci-maintainability.mjs check|update [--record] [package...] | guard <base-ref> | duplication <base-ref>');
  return 2;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  process.exitCode = main(process.argv.slice(2), { root, env: process.env, log: console.log, error: console.error });
}
