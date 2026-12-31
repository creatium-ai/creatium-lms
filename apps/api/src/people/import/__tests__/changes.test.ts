import { createHash } from 'node:crypto';
import { type ImportedChange } from '@open-lms/db';
import { expect, it } from 'vitest';
import { changesKey } from '../changes.js';

const before = {
  ...{ id: 'ada', email: 'ada@example.test', displayName: 'Ada', status: 'active' as const },
  ...{ roles: ['manager', 'author'], unitIds: ['sales'], syncedUnitIds: [], fromDirectory: false },
};
const changes: ImportedChange[] = [
  { before, displayName: 'Ada L', role: 'auditor', unitId: 'support' },
  { before: { ...before, id: 'bo' }, ownFields: [{ id: 'hours', was: null, value: 40 }] },
];
const hashOf = (said: unknown) => createHash('sha256').update(JSON.stringify(said)).digest('hex');

it('stands for all changes as one list, though it reads them one at a time', () => {
  expect(changesKey(changes)).toBe(
    hashOf([
      ['ada', ['Ada', 'Ada L'], [['author', 'manager'], 'auditor'], [['sales'], 'support']],
      ['bo', null, null, null, ['hours', null, 40]],
    ]),
  );
  expect(changesKey([])).toBe(hashOf([]));
});
