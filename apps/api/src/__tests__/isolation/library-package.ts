import { randomUUID } from 'node:crypto';
import { storeLibraryPackage } from '@open-lms/db';
import { type OpenTestDb } from '@open-lms/db/testing';

/** A SCORM package that the library keeps and no course has yet. */
export async function libraryPackage(
  db: OpenTestDb['db'],
  organisationId: string,
  userId: string,
): Promise<string> {
  const settings = {
    prerequisites: null,
    maxTimeAllowed: null,
    timeLimitAction: null,
    dataFromLms: null,
    masteryScore: null,
  };
  const entry = {
    title: 'Ladders',
    scormVersion: '1.2' as const,
    launchHref: 'index.html',
    settings,
  };
  const stored = await storeLibraryPackage(
    db,
    { organisationId, id: userId, requestId: null },
    {
      kind: 'scorm',
      title: 'Ladders',
      storagePrefix: `scorm/${organisationId}/${randomUUID()}/`,
      files: [{ pathKey: 'index.html', path: 'index.html', size: 10, contentType: 'text/html' }],
      entries: [{ ...entry, warnings: [] }],
    },
    randomUUID(),
  );
  if (stored.kind !== 'stored') {
    throw new Error('the library package of the tests was not stored');
  }
  return stored.item.id;
}
