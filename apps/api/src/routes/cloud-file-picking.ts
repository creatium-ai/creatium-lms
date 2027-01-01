import { z } from 'zod';
import { type CloudFileSource, type CloudPage } from '@open-lms/connectors';
import {
  CloseCloudFilesBody,
  CloudFileList,
  CloudFilesOpened,
  CloudFileSources,
  CloudProvider,
  ConnectorSignIn,
  ListCloudFilesBody,
  OpenCloudFilesBody,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import {
  beginCloudSignIn,
  closeCloudFiles,
  cloudAccess,
  offeredSources,
  openCloudFiles,
  takeCloudAccess,
  type CloudAccess,
  type CloudPlaces,
} from '../modules/connectors/cloud-sign-in.js';
import { asked, no } from './cloud-file-parts.js';
import { notOffered, personOf } from './my-connector-parts.js';

const LIST_MS = 20_000;

/** Picking a file in a drive, for one use of it. */
export interface CloudPicking extends CloudPlaces {
  db: () => Database;
  /** Where its routes are. */
  path: string;
  access: 'courses.manage' | 'signed-in';
  /** There is somewhere to keep a file. */
  isOn: boolean;
  /** Of one file. */
  maxBytes: number;
}

const shown = ({ provider, name, list }: CloudFileSource) => ({
  provider: CloudProvider.parse(provider),
  name,
  listed: list !== undefined,
});

function registerSources(api: Api, { path, access, isOn, ...places }: CloudPicking): void {
  /** Where a file can be copied from: what the company set up. */
  api.route({
    method: 'get',
    path,
    access,
    response: CloudFileSources,
    handler: async ({ principal }) => {
      const { organisationId } = principal;
      const sources = isOn ? await offeredSources(places.db(), places, organisationId) : [];
      return { items: sources.map(shown) };
    },
  });
}

function registerSignIn(api: Api, { path, access, ...places }: CloudPicking): void {
  /**
   * Where to send the browser to sign in for one file. It is apart from an account the person may
   * have connected, and nothing of it lasts.
   */
  api.route({
    method: 'post',
    path: `${path}/:provider/sign-in`,
    access,
    params: z.object({ provider: z.string().max(64) }),
    response: ConnectorSignIn,
    errors: ['not_found'],
    handler: async ({ principal, params: { provider } }) => {
      const url = await beginCloudSignIn(places.db(), places, personOf(principal), provider);
      if (!url) {
        throw notOffered();
      }
      return { url };
    },
  });
  /** Hands over what the provider added to the return address. The ticket stands for the sign-in. */
  api.route({
    method: 'post',
    path: `${path}/open`,
    access,
    body: OpenCloudFilesBody,
    response: CloudFilesOpened,
    errors: ['conflict', 'provider_unavailable'],
    handler: async ({ principal, body }) => {
      const person = personOf(principal);
      const ticket = await asked(openCloudFiles(places.db(), places, person, body));
      if (!ticket) {
        throw no('sign_in_over');
      }
      return { ticket };
    },
  });
}

type Opens = (
  places: CloudPicking,
  person: ReturnType<typeof personOf>,
  ticket: string,
) => Promise<CloudAccess>;

const opensWith =
  (access: typeof cloudAccess): Opens =>
  async (places, person, ticket) => {
    const opened = await access(places.db(), places, person, ticket);
    if (!opened) {
      throw no('sign_in_over');
    }
    return opened;
  };

/** What a ticket opens, for its own person. */
const openTicket = opensWith(cloudAccess);
/** The same for its one copy. */
export const takeTicket = opensWith(takeCloudAccess);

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

function registerList(api: Api, context: CloudPicking): void {
  const { path, access, maxBytes } = context;
  const fits = (size: number | null) => size === null || (size > 0 && size <= maxBytes);
  /** One part of a folder, with its folders and the files that can be taken. */
  api.route({
    method: 'post',
    path: `${path}/list`,
    access,
    body: ListCloudFilesBody,
    response: CloudFileList,
    errors: ['conflict', 'provider_unavailable'],
    handler: async ({ principal, body }) => {
      const opened = await openTicket(context, personOf(principal), body.ticket);
      const { entries, next = null } = await list(opened, body);
      return { items: entries.map((one) => ({ ...one, fits: fits(one.byteSize) })), next };
    },
  });
}

function registerClose(api: Api, { path, access, db }: CloudPicking): void {
  /** Forgets the sign-in of a pick that was left. Nothing happens when it is over already. */
  api.route({
    method: 'post',
    path: `${path}/close`,
    access,
    body: CloseCloudFilesBody,
    response: z.null(),
    status: 204,
    handler: async ({ principal, body: { ticket } }) => {
      await closeCloudFiles(db(), personOf(principal), ticket);
      return null;
    },
  });
}

/** All there is to picking a file. What becomes of it is up to the use. */
export function registerPicking(api: Api, context: CloudPicking): void {
  registerSources(api, context);
  registerSignIn(api, context);
  registerList(api, context);
  registerClose(api, context);
}
