import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { testInstalledEmployee, together } from '../employee-extraction.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

test('parts that run at the same time all end, and every failure is reported', async () => {
  const ended = [];
  const part = (name, wait, error) => async () => { await new Promise((resolve) => setTimeout(resolve, wait)); ended.push(name); if (error) throw new Error(error); };
  await together([part('slow', 20), part('fast', 1)]);
  assert.deepEqual(ended.splice(0), ['fast', 'slow'], 'they do not wait for each other');
  await assert.rejects(together([part('first', 1, 'wheel is broken'), part('good', 20), part('second', 5, 'archive is broken')]),
    (error) => /wheel is broken/.test(error.message) && /archive is broken/.test(error.message));
  assert.deepEqual(ended, ['first', 'second', 'good'], 'no process is left behind');
});

test('the tests of an installed employee see the wheel and never the source', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ci-installed-employee-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const home = path.join(directory, 'employee'), agentSource = path.join(directory, 'source-agent');
  const packages = path.join(home, '.venv/lib/python3.12/site-packages/app');
  for (const [folder, origin] of [[packages, 'wheel'], [path.join(agentSource, 'app'), 'source']]) {
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, 'agent.py'), `ORIGIN = "${origin}"\n`);
  }
  await mkdir(path.join(agentSource, 'tests'));
  const calls = [];
  const run = (location) => async (command, args, cwd) => { calls.push({ args, cwd }); return args[0] === '-I' ? `${location}\n` : ''; };
  await testInstalledEmployee({ run: run(packages), python: 'python', home, agentSource });
  assert.match(await readFile(path.join(home, 'app/agent.py'), 'utf8'), /wheel/);
  assert.ok((await lstat(path.join(home, 'app'))).isSymbolicLink());
  assert.ok((await readdir(home)).includes('tests'));
  assert.deepEqual(calls.at(-1), { args: ['-m', 'pytest', '-q', '--cov=app', '--cov-fail-under=90'], cwd: home });
  await assert.rejects(testInstalledEmployee({ run: run(path.join(agentSource, 'app')), python: 'python', home, agentSource }), /installed employee is required/);
});

test('every isolation check tests the wheel, and runs the server suite on the installed package only', async () => {
  const files = execFileSync('git', ['ls-files', 'servers/*/scripts/check-extraction.mjs'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
  const shared = await readFile(path.join(root, 'scripts/employee-extraction.mjs'), 'utf8');
  let checked = 0;
  for (const file of files) {
    const own = await readFile(path.join(root, file), 'utf8');
    // The Geologist and the Reporter have an isolation check of a different kind.
    if (!/checkExtraction|testInstalledEmployee/.test(own)) continue;
    const text = own.includes('checkExtraction(') ? shared : own;
    assert.match(text, /await testInstalledEmployee\(/, file);
    assert.match(text, /for \(const command of \["build", "type-check", "lint"\]\) await run\("npm"/, file);
    assert.match(text, /"--test-concurrency=1"/, file);
    checked++;
  }
  assert.equal(checked, 12);
});

test('a container holds its server where the container check looks for it', async () => {
  // Containers are only built in CI, so a wrong folder would otherwise be found there, after ten minutes.
  assert.match(await readFile(path.join(root, 'scripts/employee_containers.py'), 'utf8'), /home = f"\/opt\/\{server\}\/tool"/);
  for (const { server } of JSON.parse(await readFile(path.join(root, 'scripts/ci-agents.json'), 'utf8')).filter(({ containers }) => containers)) {
    const recipe = await readFile(path.join(root, 'servers', server, 'Dockerfile'), 'utf8');
    assert.deepEqual([...new Set(recipe.match(/\/opt\/[\w-]+(?=\/)/g))], [`/opt/${server}`], server);
  }
});
