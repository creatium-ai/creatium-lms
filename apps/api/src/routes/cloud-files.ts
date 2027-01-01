import { z } from 'zod';
import { type CloudFileSource, type CloudPage } from '@open-lms/connectors';
import {
  CloudFileList,
  CloudFilesOpened,
  CloudFileSources,
  CloudProvider,
  ConnectorSignIn,
  CopyCloudFileBody,
  LessonFile,
  ListCloudFilesBody,
  OpenCloudFilesBody,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { copyCloudFile } from '../lesson-files/copy-cloud-file.js';
import { lessonFileMaxBytes } from '../lesson-files/settings.js';
import {
  beginCloudSignIn,
  closeCloudFiles,
  cloudAccess,
  offeredSources,
  openCloudFiles,
  type CloudAccess,
} from '../modules/connectors/cloud-sign-in.js';
import { type Connectors } from '../modules/connectors/settings.js';
import { actorOf } from '../people/answer.js';
import { storageUnavailable } from '../videos/storage-errors.js';
import { asked, no } from './cloud-file-parts.js';
import { type LessonFileOptions } from './lesson-files.js';
import { notOffered, personOf } from './my-connector-parts.js';

const PATH = '/cloud-files';
const ACCESS = 'courses.manage';
const LIST_MS = 20_000;

interface Context {
  db: () => Database;
  connectors: Connectors;
  media: LessonFileOptions['media'];
  maxBytes: number;
}

const shown = ({ provider, name, list }: CloudFileSource) => ({
  provider: CloudProvider.parse(provider),
  name,
  listed: list !== undefined,
});

function registerSources(api: Api, { db, connectors, media }: Context): void {
  /** Where an author can copy a file from: what the company set up, and nothing without storage. */
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: CloudFileSources,
    handler: async ({ principal }) => {
      const sources = media ? await offeredSources(db(), connectors, principal.organisationId) : [];
      return { items: sources.map(shown) };
    },
  });
}

function registerSignIn(api: Api, { db, connectors }: Context): void {
  /**
   * Where to send the browser to sign in for one file. It is apart from an account the person may
   * have connected, and nothing of it lasts.
   */
  api.route({
    method: 'post',
    path: `${PATH}/:provider/sign-in`,
    access: ACCESS,
    params: z.object({ provider: z.string().max(64) }),
    response: ConnectorSignIn,
    errors: ['not_found'],
    handler: async ({ principal, params: { provider } }) => {
      const url = await beginCloudSignIn(db(), connectors, personOf(principal), provider);
      if (!url) {
        throw notOffered();
      }
      return { url };
    },
  });
  /** Hands over what the provider added to the return address. The ticket stands for the sign-in. */
  api.route({
    method: 'post',
    path: `${PATH}/open`,
    access: ACCESS,
    body: OpenCloudFilesBody,
    response: CloudFilesOpened,
    errors: ['conflict', 'provider_unavailable'],
    handler: async ({ principal, body }) => {
      const person = personOf(principal);
      const ticket = await asked(openCloudFiles(db(), connectors, person, body));
      if (!ticket) {
        throw no('sign_in_over');
      }
      return { ticket };
    },
  });
}

async function open(
  { db, connectors }: Context,
  person: ReturnType<typeof personOf>,
  ticket: string,
): Promise<CloudAccess> {
  const access = await cloudAccess(db(), connectors, person, ticket);
  if (!access) {
    throw no('sign_in_over');
  }
  return access;
}

/** Only where the LMS shows the files: elsewhere the person picks at the provider. */
async function list(
  { source, token }: CloudAccess,
  { folderId, next }: ListCloudFilesBody,
): Promise<CloudPage> {
  if (!source.list) {
    throw no('file_not_there');
  }
  return asked(source.list(token, { folderId, next }, AbortSignal.timeout(LIST_MS)));
}

function registerList(api: Api, context: Context): void {
  const { maxBytes } = context;
  const fits = (size: number | null) => size === null || (size > 0 && size <= maxBytes);
  /** One part of a folder, with its folders and the files that can be a lesson. */
  api.route({
    method: 'post',
    path: `${PATH}/list`,
    access: ACCESS,
    body: ListCloudFilesBody,
    response: CloudFileList,
    errors: ['conflict', 'provider_unavailable'],
    handler: async ({ principal, body }) => {
      const access = await open(context, personOf(principal), body.ticket);
      const { entries, next = null } = await list(access, body);
      return { items: entries.map((one) => ({ ...one, fits: fits(one.byteSize) })), next };
    },
  });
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
      const access = await open(context, person, ticket);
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
  const context = { db, connectors, media, maxBytes };
  registerSources(api, context);
  registerSignIn(api, context);
  registerList(api, context);
  registerCopy(api, context);
}
