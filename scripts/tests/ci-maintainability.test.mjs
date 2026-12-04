// Maintainability gate (#984): complexity baselines, explicit-any exemptions and
// copy-paste detection. Fixtures run the real Biome, Ruff (pinned through uv), jscpd and git.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  BASELINE, anyExemptions, approved, readIfPresent, biomeFindings, compare, discoverPackages, duplication, guard, main, measure,
  ruffFindings, scoreOf, symbolAt,
} from '../ci-maintainability.mjs';

const repoRoot = path.resolve(new URL('../..', import.meta.url).pathname);

// A deeply nested TypeScript function (Biome cognitive complexity well above 15).
const COMPLEX_TS = `export function tangled(values: number[]): number {
  let total = 0;
  for (const a of values) {
    if (a > 1) {
      for (const b of values) {
        if (b > a) {
          if (a % 2 === 0) { total += a; } else if (b % 3 === 0) { total -= b; } else { total += 1; }
        } else if (b === a) {
          while (total > 100) { total -= a > 50 ? 2 : 1; }
        }
      }
    } else if (a < 0) {
      total = a > -5 ? total + 1 : total - 1;
    }
  }
  return total;
}
`;
const SIMPLE_TS = 'export function simple(value: number): number {\n  return value + 1;\n}\n';
// A Python function over the default Ruff limits (complexity 10, 5 arguments).
const COMPLEX_PY = `def tangled(a, b, c, d, e, f):
    total = 0
    for x in (a, b, c, d, e, f):
        if x > 1:
            total += 1
        elif x > 2:
            total += 2
        elif x > 3:
            total += 3
        elif x > 4:
            total += 4
        elif x > 5:
            total += 5
        elif x > 6:
            total += 6
        elif x > 7:
            total += 7
        elif x > 8:
            total += 8
        elif x > 9:
            total += 9
        elif x > 10:
            total += 10
    return total
`;
const BIOME = JSON.stringify({
  linter: { enabled: true, rules: { recommended: false,
    complexity: { noExcessiveCognitiveComplexity: { level: 'info', options: { maxAllowedComplexity: 15 } } } } },
  files: { includes: ['src/**'] },
});
const PYPROJECT = '[project]\nname = "fixture"\nversion = "0.0.0"\n\n[tool.ruff]\nline-length = 100\n\n'
  + '[tool.ruff.lint.mccabe]\nmax-complexity = 10\n\n[tool.ruff.lint.pylint]\nmax-args = 5\n';

function repo(t) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'maintainability-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '-b', 'develop');
  git('config', 'user.name', 'Gate Test');
  git('config', 'user.email', 'gate@example.invalid');
  const write = (file, text) => { mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); writeFileSync(path.join(root, file), text); };
  const commit = (message) => { git('add', '-A'); git('commit', '-q', '-m', message); };
  return { root, git, write, commit };
}

// Tools resolve from this repository, as they do in CI; fixture packages only hold config and code.
const tools = { biome: path.join(repoRoot, 'node_modules/.bin/biome'), jscpd: path.join(repoRoot, 'node_modules/.bin/jscpd') };

test('scores and symbols are read from linter messages and source positions', () => {
  assert.equal(scoreOf('Excessive complexity of 17 detected (max: 15).'), 17);
  assert.equal(scoreOf('`tangled` is too complex (12 > 10)'), 12);
  assert.equal(scoreOf('Too many arguments in function definition (6 > 5)'), 6);
  assert.equal(scoreOf('no number here'), 1);
  assert.equal(symbolAt('const a = 1;\nexport function tangled() {}\n', 2, 17), 'tangled');
  assert.equal(symbolAt('x\n', 5, 1), 'line-5');
  // Anonymous callbacks are named by what they are assigned or passed to, not by line.
  const anonymous = (prefix) => symbolAt(`${prefix}=> {\n`, 1, prefix.length + 1);
  assert.equal(anonymous('const handler = async (event) '), 'handler');
  assert.equal(anonymous('  resolve: async ({ id }) '), 'resolve');
  assert.equal(anonymous('test("resumes after restart", async (t) '), 'test("resumes after restart")');
  assert.equal(anonymous('  values.map((value) '), 'values.map(…)');
  assert.equal(anonymous('x '), 'line-1');
  assert.equal(anonymous('const clean = (item: unknown, path: string): unknown '), 'clean');
  // Multi-line calls: the label comes from the nearest earlier line.
  assert.equal(symbolAt('sources.withSnapshot(\n  result,\n  async (file) => {\n', 3, 17), 'sources.withSnapshot(…)');
  assert.equal(symbolAt('function resolver() {\n  return async (ref) => {\n', 2, 23), 'resolver(…)');
  assert.equal(symbolAt('export async function run() {}\n', 1, 8), 'line-1', 'keywords are not names');
});

test('missing files read as absent; other read errors still fail', (t) => {
  const f = repo(t);
  assert.equal(readIfPresent(path.join(f.root, 'missing.json')), null);
  assert.throws(() => readIfPresent(f.root), { code: 'EISDIR' });
});

test('a new or worse entry is a regression; the same or lower score is not', () => {
  const base = [{ file: 'src/a.ts', rule: 'complexity', symbol: 'a', score: 20 }, { file: 'src/b.ts', rule: 'complexity', symbol: 'b', score: 18 }];
  const { regressions, improvements } = compare(base, [
    { file: 'src/a.ts', rule: 'complexity', symbol: 'a', score: 21 },
    { file: 'src/c.ts', rule: 'complexity', symbol: 'c', score: 16 },
  ]);
  assert.deepEqual(regressions.map((entry) => [entry.symbol, entry.previous]), [['a', 20], ['c', null]]);
  assert.deepEqual(improvements.map((entry) => entry.symbol), ['b']);
  assert.deepEqual(compare(base, base), { regressions: [], improvements: [] });
});

test('packages are discovered from their own Biome or Ruff configuration', (t) => {
  const f = repo(t);
  f.write('servers/one/biome.json', BIOME);
  f.write('agents/two/pyproject.toml', PYPROJECT);
  f.write('tools/none/pyproject.toml', '[project]\nname = "plain"\n');
  f.commit('packages');
  assert.deepEqual(discoverPackages(f.root), [
    { dir: 'agents/two', biome: false, ruff: true },
    { dir: 'servers/one', biome: true, ruff: false },
  ]);
});

test('real Biome and Ruff report over-limit functions by name and score', (t) => {
  const f = repo(t);
  f.write('servers/one/biome.json', BIOME);
  f.write('servers/one/src/tangled.ts', COMPLEX_TS);
  f.write('servers/one/src/simple.ts', SIMPLE_TS);
  f.write('agents/two/pyproject.toml', PYPROJECT);
  f.write('agents/two/app/logic.py', COMPLEX_PY);
  const ts = biomeFindings(f.root, 'servers/one', tools.biome);
  assert.equal(ts.length, 1);
  assert.equal(ts[0].file, 'src/tangled.ts');
  assert.equal(ts[0].symbol, 'tangled');
  assert.ok(ts[0].score > 15);
  const py = ruffFindings(f.root, 'agents/two');
  assert.deepEqual(py.map((entry) => entry.rule).sort(), ['C901', 'PLR0913']);
  assert.ok(py.every((entry) => entry.file === 'app/logic.py' && entry.symbol === 'tangled'));
  assert.equal(py.find((entry) => entry.rule === 'PLR0913').score, 6);
});

test('check fails on a new complex function, passes once it is in the baseline, and update only shrinks', (t) => {
  const f = repo(t);
  f.write('servers/one/biome.json', BIOME);
  f.write('servers/one/src/simple.ts', SIMPLE_TS);
  f.commit('baseline');
  const out = [];
  const io = { root: f.root, env: {}, log: (line) => out.push(line), error: (line) => out.push(line), tools };
  assert.equal(main(['update'], io), 0);
  assert.deepEqual(JSON.parse(readFileSync(path.join(f.root, 'servers/one', BASELINE), 'utf8')).entries, []);
  f.write('servers/one/src/tangled.ts', COMPLEX_TS);
  assert.equal(main(['check'], io), 1);
  assert.match(out.join('\n'), /servers\/one\/src\/tangled\.ts: tangled noExcessiveCognitiveComplexity score \d+ \(new\)/);
  assert.equal(main(['update'], io), 1, 'update without --record must refuse to record growth');
  assert.equal(main(['update', '--record', 'servers/one'], io), 0);
  assert.equal(main(['check', 'servers/one'], io), 0);
  rmSync(path.join(f.root, 'servers/one/src/tangled.ts'));
  out.length = 0;
  assert.equal(main(['check'], io), 0);
  assert.match(out.join('\n'), /1 improved/);
  assert.equal(main(['update'], io), 0);
  assert.equal(measure(f.root, discoverPackages(f.root), tools).get('servers/one').length, 0);
  assert.equal(main(['check', 'servers/missing'], io), 2);
  assert.equal(main(['unknown'], io), 2);
});

test('the real Biome config of every package rejects explicit any outside its listed exemptions', (t) => {
  const f = repo(t);
  // Geowiz's own configuration, unchanged: noExplicitAny is an error and no file is exempt.
  f.write('servers/one/biome.json', readFileSync(path.join(repoRoot, 'servers/geowiz/biome.json'), 'utf8'));
  f.write('servers/one/src/loose.ts', 'export function loose(value: any): number {\n\treturn value.count;\n}\n');
  const lint = () => execFileSync(tools.biome, ['lint', 'src'], { cwd: path.join(f.root, 'servers/one'), encoding: 'utf8', stdio: 'pipe' });
  assert.throws(lint, (error) => /noExplicitAny/.test(`${error.stdout}${error.stderr}`));
  f.write('servers/one/src/loose.ts', 'export function loose(value: { count: number }): number {\n\treturn value.count;\n}\n');
  assert.doesNotThrow(lint);
  for (const file of execFileSync('git', ['ls-files', '*biome.json'], { cwd: repoRoot, encoding: 'utf8' }).trim().split('\n')) {
    const config = JSON.parse(readFileSync(path.join(repoRoot, file), 'utf8'));
    assert.equal(config.linter.rules.suspicious.noExplicitAny, 'error', file);
  }
});

test('explicit-any exemptions are read from Biome overrides', () => {
  const config = {
    linter: { rules: { suspicious: { noExplicitAny: 'error' } } },
    overrides: [
      { includes: ['src/b.ts', 'src/a.ts'], linter: { rules: { suspicious: { noExplicitAny: 'off' } } } },
      { includes: ['tests/**'], linter: { rules: { style: { useConst: 'off' } } } },
    ],
  };
  assert.deepEqual(anyExemptions(JSON.stringify(config)), ['src/a.ts', 'src/b.ts']);
  assert.deepEqual(anyExemptions(JSON.stringify({ linter: { rules: { suspicious: { noExplicitAny: 'off' } } } })), ['**']);
  assert.deepEqual(anyExemptions('{}'), ['**'], 'the rule is not an error unless configured as one');
  // A downgrade to a warning or info lets `any` through lint, so it counts as an exemption.
  for (const level of ['warn', 'info', { level: 'warn' }, { level: 'off' }])
    assert.deepEqual(anyExemptions(JSON.stringify({ linter: { rules: { suspicious: { noExplicitAny: level } } } })), ['**']);
  assert.deepEqual(anyExemptions(JSON.stringify({ linter: { rules: { suspicious: { noExplicitAny: { level: 'error' } } } } })), []);
});

test('guard: baselines and any-exemptions may shrink freely; growth needs maintainer approval', (t) => {
  const f = repo(t);
  const exempt = (files) => JSON.stringify({ linter: { rules: { suspicious: { noExplicitAny: 'error' } } },
    overrides: files.length ? [{ includes: files, linter: { rules: { suspicious: { noExplicitAny: 'off' } } } }] : [] });
  const entry = (score) => ({ file: 'src/a.ts', rule: 'noExcessiveCognitiveComplexity', symbol: 'a', score });
  f.write('servers/one/biome.json', exempt(['tests/old.test.ts']));
  f.write(`servers/one/${BASELINE}`, JSON.stringify({ entries: [entry(20)] }));
  f.commit('base');
  const base = f.git('rev-parse', 'HEAD');
  const packages = discoverPackages(f.root);
  assert.deepEqual(guard(f.root, base, packages), { growth: [], bootstrap: false });
  f.write(`servers/one/${BASELINE}`, JSON.stringify({ entries: [entry(19)] }));
  f.write('servers/one/biome.json', exempt([]));
  assert.deepEqual(guard(f.root, base, packages).growth, [], 'shrinking needs no approval');
  f.write(`servers/one/${BASELINE}`, JSON.stringify({ entries: [entry(25)] }));
  f.write('servers/one/biome.json', exempt(['src/new.ts']));
  const { growth } = guard(f.root, base, packages);
  assert.equal(growth.length, 2);
  assert.match(growth.join('\n'), /baseline 20/);
  assert.match(growth.join('\n'), /explicit any exemption added: src\/new\.ts/);
  const out = [];
  const io = (env) => ({ root: f.root, env, log: (line) => out.push(line), error: (line) => out.push(line), tools });
  assert.equal(main(['guard', base], io({})), 1);
  assert.match(out.join('\n'), /maintainability-approved/);
  assert.equal(main(['guard', base], io({ MAINTAINABILITY_APPROVED: 'true' })), 0);
  assert.equal(main(['guard'], io({})), 2);
});

test('guard: the first recording of baselines is a bootstrap, and narrowing a blanket any exemption is not growth', (t) => {
  const f = repo(t);
  f.write('servers/one/biome.json', JSON.stringify({ linter: { rules: { suspicious: { noExplicitAny: 'off' } } } }));
  f.commit('before the gate');
  const base = f.git('rev-parse', 'HEAD');
  f.write(`servers/one/${BASELINE}`, JSON.stringify({ entries: [{ file: 'src/a.ts', rule: 'noExcessiveCognitiveComplexity', symbol: 'a', score: 40 }] }));
  f.write('servers/one/biome.json', JSON.stringify({ linter: { rules: { suspicious: { noExplicitAny: 'error' } } },
    overrides: [{ includes: ['tests/legacy.test.ts'], linter: { rules: { suspicious: { noExplicitAny: 'off' } } } }] }));
  const result = guard(f.root, base, discoverPackages(f.root));
  assert.deepEqual(result, { growth: [], bootstrap: true });
  f.commit('gate recorded');
  const gated = f.git('rev-parse', 'HEAD');
  f.write('servers/two/biome.json', JSON.stringify({}));
  f.write(`servers/two/${BASELINE}`, JSON.stringify({ entries: [{ file: 'src/b.ts', rule: 'noExcessiveCognitiveComplexity', symbol: 'b', score: 30 }] }));
  const later = guard(f.root, gated, discoverPackages(f.root));
  assert.equal(later.bootstrap, false);
  assert.match(later.growth.join('\n'), /servers\/two\/src\/b\.ts: b .* \(new\)/, 'a package added later needs approval for its baseline');
});

test('guard: loosening a limit, adding a suppression comment or widening copy-paste settings is growth', (t) => {
  const f = repo(t);
  const biome = (max) => JSON.stringify({ linter: { rules: { suspicious: { noExplicitAny: 'error' },
    complexity: { noExcessiveCognitiveComplexity: { level: 'info', options: { maxAllowedComplexity: max } } } } } });
  const pyproject = (args) => `${PYPROJECT.replace('max-args = 5', `max-args = ${args}`)}`;
  const jscpd = (minLines, ignore) => JSON.stringify({ path: ['.'], minLines, minTokens: 70, ignore });
  f.write('servers/one/biome.json', biome(15));
  f.write(`servers/one/${BASELINE}`, JSON.stringify({ entries: [] }));
  f.write('servers/one/src/a.ts', SIMPLE_TS);
  f.write('agents/two/pyproject.toml', pyproject(5));
  f.write(`agents/two/${BASELINE}`, JSON.stringify({ entries: [] }));
  f.write('agents/two/app/a.py', 'def a():\n    return 1\n');
  f.write('.jscpd.json', jscpd(10, ['**/tests/**']));
  f.commit('gated');
  const base = f.git('rev-parse', 'HEAD');
  const packages = discoverPackages(f.root);
  assert.deepEqual(guard(f.root, base, packages).growth, []);
  f.write('servers/one/biome.json', biome(25));
  f.write('agents/two/pyproject.toml', pyproject(9));
  f.write('servers/one/src/a.ts', `// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: later\n${SIMPLE_TS}`);
  f.write('agents/two/app/a.py', 'def a():  # noqa: C901\n    return 1\n');
  f.write('.jscpd.json', jscpd(20, ['**/tests/**', 'servers/**']));
  const growth = guard(f.root, base, packages).growth.join('\n');
  assert.match(growth, /servers\/one: complexity limit maxAllowedComplexity raised from 15 to 25/);
  assert.match(growth, /agents\/two: complexity limit max-args raised from 5 to 9/);
  assert.match(growth, /servers\/one: suppression comments added: 1/);
  assert.match(growth, /agents\/two: suppression comments added: 1/);
  assert.match(growth, /\.jscpd\.json: minLines raised from 10 to 20/);
  assert.match(growth, /\.jscpd\.json: ignore added: servers\/\*\*/);
  // Turning the complexity rule off is loosening too.
  f.write('servers/one/biome.json', JSON.stringify({ linter: { rules: { complexity: { noExcessiveCognitiveComplexity: 'off' } } } }));
  assert.match(guard(f.root, base, packages).growth.join('\n'), /servers\/one: complexity limit level raised from info to off/);
});

test('guard: broad suppressions and narrowed lint scope or ignores need approval; exemption removal does not', (t) => {
  const f = repo(t);
  const biome = (extra = {}) => JSON.stringify({ linter: { rules: { suspicious: { noExplicitAny: 'error' },
    complexity: { noExcessiveCognitiveComplexity: { level: 'info', options: { maxAllowedComplexity: 15 } } } } },
    files: { includes: ['src/**'] },
    overrides: [{ includes: ['tests/old.test.ts'], linter: { rules: { suspicious: { noExplicitAny: 'off' } } } }], ...extra });
  f.write('servers/one/biome.json', biome());
  f.write(`servers/one/${BASELINE}`, JSON.stringify({ entries: [] }));
  f.write('servers/one/src/a.ts', SIMPLE_TS);
  f.write('agents/two/pyproject.toml', PYPROJECT);
  f.write(`agents/two/${BASELINE}`, JSON.stringify({ entries: [] }));
  f.write('agents/two/app/a.py', 'def a():\n    return 1\n');
  f.commit('gated');
  const base = f.git('rev-parse', 'HEAD');
  const packages = discoverPackages(f.root);
  const growth = () => guard(f.root, base, packages).growth.join('\n');
  // Removing an any exemption and lowering a limit only tighten the gate.
  f.write('servers/one/biome.json', biome({ overrides: [] }));
  f.write('agents/two/pyproject.toml', PYPROJECT.replace('max-args = 5', 'max-args = 4'));
  assert.equal(growth(), '');
  f.write('servers/one/src/a.ts', `// biome-ignore lint/complexity: later\n${SIMPLE_TS}`);
  f.write('agents/two/app/a.py', 'def a():  # noqa\n    return 1\n');
  assert.match(growth(), /servers\/one: suppression comments added: 1/);
  assert.match(growth(), /agents\/two: suppression comments added: 1/);
  f.write('servers/one/src/a.ts', SIMPLE_TS);
  f.write('agents/two/app/a.py', 'def a():\n    return 1\n');
  f.write('servers/one/biome.json', biome({ files: { includes: ['src/keep/**'] } }));
  f.write('agents/two/pyproject.toml', `${PYPROJECT}\n[tool.ruff.lint.per-file-ignores]\n"app/a.py" = ["C901"]\n`);
  f.write('agents/two/ruff.toml', '[lint]\nignore = ["PLR0913"]\n');
  const scope = growth();
  assert.match(scope, /servers\/one: lint scope or ignore settings changed in biome\.json/);
  assert.match(scope, /agents\/two: lint scope or ignore settings changed in pyproject\.toml/);
  assert.match(scope, /agents\/two: lint scope or ignore settings changed in ruff\.toml/);
  // Biome linter.includes, a nested ruff.toml, an uppercase NOQA and leaving the gate entirely.
  f.write('servers/one/biome.json', biome({ linter: { includes: ['tests/**'], rules: {} } }));
  f.write('agents/two/pyproject.toml', PYPROJECT);
  rmSync(path.join(f.root, 'agents/two/ruff.toml'));
  f.write('agents/two/app/ruff.toml', 'extend = "../pyproject.toml"\n');
  f.write('agents/two/app/a.py', 'def a():  # NOQA\n    return 1\n');
  const more = growth();
  assert.match(more, /servers\/one: lint scope or ignore settings changed in biome\.json/);
  assert.match(more, /agents\/two: lint scope or ignore settings changed in app\/ruff\.toml/);
  assert.match(more, /agents\/two: suppression comments added: 1/);
  // Any other Biome key that changes what is read (vcs ignore files, extends) counts too;
  // formatter and schema changes do not.
  f.write('agents/two/app/a.py', 'def a():\n    return 1\n');
  rmSync(path.join(f.root, 'agents/two/app/ruff.toml'));
  for (const extra of [{ vcs: { enabled: true, clientKind: 'git', useIgnoreFile: true } }, { extends: ['./extra.json'] }]) {
    f.write('servers/one/biome.json', biome(extra));
    assert.match(growth(), /servers\/one: lint scope or ignore settings changed in biome\.json/);
  }
  f.write('servers/one/biome.json', biome({ $schema: 'https://biomejs.dev/schemas/9.9.9/schema.json', formatter: { lineWidth: 100 } }));
  assert.doesNotMatch(growth(), /servers\/one/);
  f.write('agents/two/app/ruff.toml', 'extend = "../pyproject.toml"\n');
  f.write('agents/two/pyproject.toml', '[project]\nname = "fixture"\n');
  rmSync(path.join(f.root, 'agents/two/app/ruff.toml'));
  assert.match(guard(f.root, base, discoverPackages(f.root)).growth.join('\n'), /agents\/two: package no longer checked by the gate/);
});

test('approval comes from a live PR label in CI, so re-running a job after labelling works', () => {
  const labels = (names) => () => JSON.stringify({ labels: names.map((name) => ({ name })) });
  assert.equal(approved({ MAINTAINABILITY_PR: '12' }, labels(['maintainability-approved'])), true);
  assert.equal(approved({ MAINTAINABILITY_PR: '12' }, labels(['tdd'])), false);
  assert.equal(approved({ MAINTAINABILITY_PR: '12', MAINTAINABILITY_APPROVED: 'true' }, labels([])), false,
    'in CI only the PR label can approve');
  assert.equal(approved({ MAINTAINABILITY_APPROVED: 'true' }), true);
  assert.equal(approved({}), false);
  assert.equal(approved({ MAINTAINABILITY_PR: '' }), false, 'pushes carry an empty PR number');
  assert.throws(() => approved({ MAINTAINABILITY_PR: 'x' }), /PR number/);
});

test('duplication: a block copied into another package fails against the base, naming both places', (t) => {
  const f = repo(t);
  const block = Array.from({ length: 14 }, (_, i) =>
    `  if (input.field${i} === undefined || input.field${i} === null) throw new Error("missing field${i} in request");`).join('\n');
  f.write('.jscpd.json', JSON.stringify({ path: ['.'], format: ['typescript'], minLines: 10, minTokens: 70,
    ignore: ['**/node_modules/**'], reporters: ['console'] }));
  f.write('servers/one/src/check.ts', `export function check(input: Record<string, unknown>) {\n${block}\n}\n`);
  f.write('servers/two/src/other.ts', SIMPLE_TS);
  f.commit('base');
  const base = f.git('rev-parse', 'HEAD');
  assert.equal(duplication(f.root, base, tools).newClones, 0);
  f.write('servers/two/src/copy.ts', `export function copy(input: Record<string, unknown>) {\n${block}\n}\n`);
  const result = duplication(f.root, base, tools);
  assert.equal(result.newClones, 1);
  assert.match(result.output, /\[NEW\]/);
  assert.match(result.output, /servers\/one\/src\/check\.ts/);
  assert.match(result.output, /servers\/two\/src\/copy\.ts/);
  assert.doesNotMatch(result.output, /\x1b\[|Total:|JSON report/, 'only the new clone blocks, without colour codes');
  const out = [];
  const io = (env) => ({ root: f.root, env, log: (line) => out.push(line), error: (line) => out.push(line), tools });
  assert.equal(main(['duplication', base], io({})), 1);
  assert.match(out.join('\n'), /copy\.ts/);
  assert.equal(main(['duplication', base], io({ MAINTAINABILITY_APPROVED: 'true' })), 0);
  assert.equal(main(['duplication'], io({})), 2);
});

test('every package in this repository passes its committed baseline', () => {
  const out = [];
  const code = main(['check'], { root: repoRoot, env: {}, log: (line) => out.push(line), error: (line) => out.push(line), tools });
  assert.equal(code, 0, out.join('\n'));
});

test('CI runs the gate in the workspace job and the contributor pre-commit steps include it', () => {
  const workflow = readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
  assert.match(workflow, /node scripts\/ci-maintainability\.mjs check/);
  assert.match(workflow, /node scripts\/ci-maintainability\.mjs guard/);
  assert.match(workflow, /node scripts\/ci-maintainability\.mjs duplication/);
  assert.match(readFileSync(path.join(repoRoot, 'CONTRIBUTING.md'), 'utf8'), /pnpm maintainability/);
});
