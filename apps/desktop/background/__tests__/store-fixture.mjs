import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { snapshot } from '../planner.mjs';

const address = 'https://learn.example/one';
const id = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
const now = Date.now();
const dueAt = new Date(now).toISOString();
const [row] = snapshot(
  [{ enrolmentId: id, course: { id }, state: 'in_progress', available: true, dueAt }],
  now,
);
const alarm = { key: id, at: now + 60000 };
const held = id + '/overdue/' + dueAt;

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'lms-store-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'background.json');
  const backups = () =>
    readdirSync(dir)
      .filter((name) => name !== 'background.json')
      .map((name) => readFileSync(join(dir, name), 'utf8'));
  return { file, backups };
}

export { address, id, now, row, alarm, held, fixture };
