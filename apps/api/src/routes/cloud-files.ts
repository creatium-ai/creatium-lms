import { CopyCloudFileBody, LessonFile } from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { copyCloudFile } from '../lesson-files/copy-cloud-file.js';
import { lessonFileMaxBytes } from '../lesson-files/settings.js';
import { closeCloudFiles, LESSON_SOURCES } from '../modules/connectors/cloud-sign-in.js';
import { type Connectors } from '../modules/connectors/settings.js';
import { actorOf } from '../people/answer.js';
import { storageUnavailable } from '../videos/storage-errors.js';
import { asked, no } from './cloud-file-parts.js';
import { openTicket, registerPicking, type CloudPicking } from './cloud-file-picking.js';
import { type LessonFileOptions } from './lesson-files.js';
import { personOf } from './my-connector-parts.js';

const PATH = '/cloud-files';
const ACCESS = 'courses.manage' as const;

interface Context extends CloudPicking {
  media: LessonFileOptions['media'];
}

function registerCopy(api: Api, context: Context): void {
  const { db, media, maxBytes } = context;
  /**
   * Copies the file into the LMS, as an upload would, with the same limits. The copy does not
   * follow the file. The sign-in is over once it is made.
   */
  api.route({
    method: 'post',
    path: `${PATH}/copy`,
    access: ACCESS,
    body: CopyCloudFileBody,
    response: LessonFile,
    status: 201,
    errors: [
      'payload_too_large',
      'unsupported_file',
      'company_storage_limit',
      'conflict',
      'provider_unavailable',
      'storage_unavailable',
    ],
    handler: async ({ principal, requestId, body: { ticket, fileId }, log, gone }) => {
      if (!media) {
        throw storageUnavailable();
      }
      const person = personOf(principal);
      const access = await openTicket(context, person, ticket);
      const upload = {
        db: db(),
        store: media,
        actor: actorOf(principal, requestId),
        maxBytes,
        log,
      };
      const file = await asked(copyCloudFile(upload, access, fileId, gone));
      if (!file) {
        throw no('file_not_there');
      }
      await closeCloudFiles(db(), person, ticket);
      return file;
    },
  });
}

/** Copies of files that authors keep elsewhere. They exist only while connectors are on. */
export function registerCloudFileRoutes(
  api: Api,
  db: () => Database,
  connectors: Connectors,
  { media, lessonFileMaxBytes: maxBytes = lessonFileMaxBytes() }: LessonFileOptions,
): void {
  const picking = { db, connectors, sources: LESSON_SOURCES, maxBytes, path: PATH, access: ACCESS };
  const context = { ...picking, media, isOn: media !== undefined } as const;
  registerPicking(api, context);
  registerCopy(api, context);
}
