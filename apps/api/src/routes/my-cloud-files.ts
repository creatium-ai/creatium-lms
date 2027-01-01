import {
  CopyCloudFileBody,
  HAND_IN_FILE_LIMITS as LIMITS,
  MyHandInFileParams,
  MyHandIns,
} from '@open-lms/contracts';
import { type Database, keepHandInFile } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { type ArrivingFile, withCloudFile } from '../lesson-files/cloud-file.js';
import { closeCloudFiles, HAND_IN_SOURCES } from '../modules/connectors/cloud-sign-in.js';
import { type Connectors } from '../modules/connectors/settings.js';
import { asked, no } from './cloud-file-parts.js';
import { openTicket, registerPicking } from './cloud-file-picking.js';
import { personOf } from './my-connector-parts.js';
import { answered, contentOf, fileTooLarge, NOT_TAKEN, ownerOf } from './my-hand-in-files.js';

/** What an upload would have sent. A file that is too large is refused before any of it is read. */
async function arrived({ name, byteSize, open }: ArrivingFile) {
  if (byteSize !== null && byteSize > LIMITS.fileBytes) {
    throw fileTooLarge();
  }
  return { name, ...(await contentOf(await open())) };
}

/**
 * Files that people who learn keep elsewhere, for the work they hand in. Everyone may pick from a
 * drive of their own; only the learner of an assignment can add one to it.
 */
export function registerMyCloudFileRoutes(
  api: Api,
  db: () => Database,
  connectors: Connectors,
): void {
  const context = {
    ...{ db, connectors, sources: HAND_IN_SOURCES, maxBytes: LIMITS.fileBytes },
    ...{ path: '/me/cloud-files', access: 'signed-in', isOn: true },
  } as const;
  registerPicking(api, context);

  /**
   * Keeps a copy of the picked file for the version I hand in next, as an upload of it would, with
   * the same limits. The sign-in is over at once, whatever comes of it.
   */
  api.route({
    method: 'post',
    path: '/me/attempts/:attemptId/hand-in-files/:fileId/copy',
    access: 'signed-in',
    params: MyHandInFileParams,
    body: CopyCloudFileBody,
    response: MyHandIns,
    errors: [...NOT_TAKEN, 'provider_unavailable'],
    handler: async ({ principal, params, body: { ticket, fileId }, gone }) => {
      const person = personOf(principal);
      const access = await openTicket(context, person, ticket);
      await closeCloudFiles(db(), person, ticket);
      const file = await asked(withCloudFile(access, fileId, gone, arrived));
      if (!file) {
        throw no('file_not_there');
      }
      const mine = { ...ownerOf(principal, params), ...file, limits: LIMITS };
      return answered(await keepHandInFile(db(), mine));
    },
  });
}
