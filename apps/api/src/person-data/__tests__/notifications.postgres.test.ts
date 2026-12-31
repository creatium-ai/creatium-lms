import { expect, it } from 'vitest';
import { exportOwnData } from '@open-lms/db';
import {
  openRealPostgres,
  seedOrganisation,
  seedPersonData,
  type TestDb,
} from '@open-lms/db/testing';
import { readZip } from '../../__tests__/read-zip.js';
import { personFile } from '../file.js';

const url = process.env.TEST_POSTGRES_URL;

it.skipIf(!url)('downloads only my delivery and opening times', async () => {
  const real = await openRealPostgres(url!, 'receipt_export');
  try {
    const db = real.db as unknown as TestDb;
    const organisationId = await seedOrganisation(db);
    const { person } = await seedPersonData(db, organisationId);
    await seedPersonData(db, organisationId);
    const actor = { organisationId, id: person.id, requestId: 'download' };
    const result = await exportOwnData(db, actor, personFile(new Date()));
    if (!result.ok) {
      throw new Error(result.refused);
    }
    const files = await readZip(Buffer.concat(result.file));
    const data = JSON.parse(files['person.json']);
    expect(data.devices).toEqual([{ platform: 'ios', created_at: '2026-01-01T09:00:00+00:00' }]);
    expect(JSON.stringify(files)).not.toContain('phone-' + person.id);
    expect(data.notifications).toEqual([
      { sent_at: '2026-01-01T09:00:00+00:00', opened_at: '2026-01-01T09:15:00+00:00' },
      { sent_at: '2026-01-02T09:00:00+00:00', opened_at: null },
    ]);
    expect(files['index.html']).toContain(
      '<td>2026-01-01 09:00 UTC</td><td>2026-01-01 09:15 UTC</td>',
    );
  } finally {
    await real.close();
  }
});
