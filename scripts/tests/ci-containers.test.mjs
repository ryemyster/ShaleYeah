import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
for (const server of ['curve-smith', 'econobot', 'risk-analysis', 'title', 'legal']) {
  test(`${server}: without a container runtime the check says so, before it reads a bundle`, async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'container-denial-'));
    try {
      const report = path.join(directory, 'decision.json');
      await fs.writeFile(path.join(directory, 'docker'), '#!/bin/sh\nprintf \'{"ServerErrors":["fixture unavailable"]}\\n\'\n', { mode: 0o700 });
      const script = path.join(root, 'servers', server, 'scripts/check-containers.py');
      await assert.rejects(promisify(execFile)('python3', [script, '--bundle', path.join(directory, 'absent'), '--report', report], {
        env: { ...process.env, PATH: `${directory}:${process.env.PATH}` },
      }));
      const decision = JSON.parse(await fs.readFile(report, 'utf8'));
      assert.deepEqual([decision.status, decision.professionalAcceptance, decision.failures, decision.images],
        ['blocked', false, ['container_runtime_unavailable'], {}]);
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });
}
