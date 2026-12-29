import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { executablePath } from '../../__tests__/runtime.mjs';

const profile = await mkdtemp(join(tmpdir(), 'lms-sample-test-'));
const saved = join(profile, 'background.json');
const content = '{"sites":[],"explained":true}';
try {
  await writeFile(saved, content);
  await promisify(execFile)(
    executablePath,
    [join(import.meta.dirname, 'sample.mjs'), '--hidden', '--user-data-dir=' + profile],
    { timeout: 60000, windowsHide: true },
  );
  assert.equal(await readFile(saved, 'utf8'), content);
  const [data, session] = JSON.parse(await readFile(join(profile, 'paths.json'), 'utf8'));
  assert.notEqual(data, profile);
  assert.equal(session, data);
  await assert.rejects(readFile(join(data, 'background.json')), { code: 'ENOENT' });
} finally {
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
