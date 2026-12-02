import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
const runner = path.resolve('scripts/run-tests.sh');
function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'ci-discovery-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
test('missing and empty required test directories fail discovery', (t) => {
  const root = fixture(t);
  assert.notEqual(spawnSync('bash', [runner], { cwd: root }).status, 0);
  mkdirSync(path.join(root, 'tests'));
  assert.notEqual(spawnSync('bash', [runner], { cwd: root }).status, 0);
});
test('every discovered suite runs, including formerly excluded basenames, and a failure is retained', (t) => {
  const root = fixture(t); mkdirSync(path.join(root, 'tests')); mkdirSync(path.join(root, 'bin'));
  const files = ['mcp-integration.test.ts', 'mcp-server-infrastructure.test.ts', 'server-signal.test.ts', 'ordinary.test.ts'];
  for (const file of files) writeFileSync(path.join(root, 'tests', file), 'fixture');
  const node = path.join(root, 'bin/node'), log = path.join(root, 'calls');
  writeFileSync(node, '#!/bin/sh\nprintf "%s\\n" "$3" >> "$TEST_LOG"\ncase "$3" in *server-signal*) exit 7;; esac\n');
  chmodSync(node, 0o755);
  const env = { ...process.env, PATH: `${path.join(root, 'bin')}:${process.env.PATH}`, TEST_LOG: log };
  assert.notEqual(spawnSync('bash', [runner], { cwd: root, env }).status, 0);
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n').map((file) => path.basename(file)).sort(), files.sort());
});
