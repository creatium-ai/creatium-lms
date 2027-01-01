import { priorLearning, priorLearningFiles } from '../schema.js';
import { type TestDb } from './test-db.js';

interface Given {
  organisationId: string;
  userId: string;
}

/** What every PDF starts and ends with. */
export const PDF_BYTES = Buffer.from('%PDF-1.7\nA certificate\n%%EOF\n');

/** A certificate from elsewhere with a file, which nobody has reviewed. */
export async function seedPriorLearning(db: TestDb, owner: Given): Promise<string> {
  const [added] = await db
    .insert(priorLearning)
    .values({
      ...owner,
      title: 'First aid',
      issuer: 'Northwind Training',
      issuedOn: '2026-03-01',
      link: 'https://example.org/certificates/1',
    })
    .returning();
  await db.insert(priorLearningFiles).values({
    ...owner,
    priorLearningId: added.id,
    contentType: 'application/pdf',
    bytes: PDF_BYTES,
  });
  return added.id;
}
