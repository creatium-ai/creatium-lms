import { afterAll, beforeAll, expect, it } from 'vitest';
import { textDocument } from '../../__tests__/cmi5-seeds.js';
import { seedPersonData } from '../../__tests__/person-data-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { xapiDocuments } from '../../schema.js';
import { readPersonData } from '../read.js';
import { type PersonKey } from '../types.js';

let t: OpenTestDb;
let owner: PersonKey;

beforeAll(async () => {
  t = await openTestDb();
  const organisationId = await seedOrganisation(t.db);
  const { person } = await seedPersonData(t.db, organisationId);
  owner = { organisationId, userId: person.id };
  const document = (key: number, documentId: string, day: string) => ({
    id: `00000000-0000-4000-8000-00000000000${key}`,
    documentId,
    updatedAt: new Date(day),
    userId: person.id,
    ...textDocument(documentId),
  });
  await t.db
    .insert(xapiDocuments)
    .values([
      document(1, 'third', '2000-01-02'),
      document(3, 'second', '2000-01-01'),
      document(2, 'first', '2000-01-01'),
    ]);
});
afterAll(() => t.close());

it('orders rows by time, breaking ties by key across batches', async () => {
  const documents: unknown[] = [];
  await readPersonData(t.db, { ...owner, isOneself: true }, ({ as }, rows) => {
    if (as === 'documents') {
      documents.push(...rows.map((row) => row.document_id));
    }
  });
  expect(documents.slice(0, 3)).toEqual(['first', 'second', 'third']);
});

it('takes documents one at a time with a turn between rows', async () => {
  let ready = true;
  let taken = 0;
  await readPersonData(t.db, { ...owner, isOneself: true }, ({ as }, rows) => {
    if (as === 'documents') {
      expect(rows).toHaveLength(1);
      expect(ready).toBe(true);
      taken++;
      ready = false;
      setImmediate(() => {
        ready = true;
      });
    }
  });
  expect(taken).toBeGreaterThan(1);
});
