import { AiCoach, AiCoachChange, AiCoachPicture, CoachPictureSeen } from '@open-lms/contracts';
import {
  findAiCoach,
  findAiCoachPicture,
  saveAiCoach,
  saveAiCoachPicture,
  type AiCoachPictureSaved,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';
import { type Api } from '../http/route.js';
import { actorOf } from '../people/answer.js';
import { pictureOf, pictureUpload } from './picture.js';

const MANAGE = 'org.manage';
const PATH = '/admin/ai-coach';
const PICTURE_PATH = '/admin/ai-coach/picture';

function registerReadRoutes(api: Api, db: () => Database): void {
  /** The coach of the caller's organisation. Null in it: what the install has. */
  api.route({
    method: 'get',
    path: '/me/ai-coach',
    access: 'signed-in',
    response: AiCoach,
    handler: ({ principal }) => findAiCoach(db(), principal.organisationId),
  });

  /** The picture itself. */
  api.route({
    method: 'get',
    path: '/me/ai-coach/picture',
    access: 'signed-in',
    response: AiCoachPicture,
    errors: ['not_found'],
    handler: async ({ principal }) => {
      const row = await findAiCoachPicture(db(), principal.organisationId);
      if (!row) {
        throw new ApiError('not_found', 'The coach of this organization has no picture of its own');
      }
      const { version, contentType, bytes } = row;
      return { version, contentType, data: bytes.toString('base64') };
    },
  });
}

/** Undefined when the caller does not say what it saw. */
const versionOf = ({ seenPicture }: CoachPictureSeen): string | null | undefined =>
  seenPicture === 'none' ? null : seenPicture;

function assertSaved({ status }: AiCoachPictureSaved): void {
  if (status === 'changed_meanwhile') {
    throw changedMeanwhile('the picture of the coach', ['picture']);
  }
}

function registerPictureRoutes(api: Api, db: () => Database): void {
  api.route({
    method: 'put',
    path: PICTURE_PATH,
    access: MANAGE,
    ...pictureUpload(db, 'coach'),
    query: CoachPictureSeen,
    response: AiCoach,
    errors: ['conflict', 'company_storage_limit'],
    handler: async ({ principal, requestId, query, body, log }) => {
      const picture = pictureOf(body);
      const actor = actorOf(principal, requestId);
      assertSaved(await saveAiCoachPicture(db(), actor, picture, versionOf(query)));
      log({ level: 'info', msg: 'ai coach picture saved', byteSize: picture.bytes.length });
      return findAiCoach(db(), principal.organisationId);
    },
  });

  api.route({
    method: 'delete',
    path: PICTURE_PATH,
    access: MANAGE,
    query: CoachPictureSeen,
    response: AiCoach,
    errors: ['conflict'],
    handler: async ({ principal, requestId, query, log }) => {
      const actor = actorOf(principal, requestId);
      assertSaved(await saveAiCoachPicture(db(), actor, null, versionOf(query)));
      log({ level: 'info', msg: 'ai coach picture removed' });
      return findAiCoach(db(), principal.organisationId);
    },
  });
}

/** The coach that learners see on every screen, for the caller's organisation only. */
export function registerAiCoachRoutes(api: Api, db: () => Database): void {
  registerReadRoutes(api, db);
  registerPictureRoutes(api, db);

  /** Switches the coach on or off, and sets its name and address. */
  api.route({
    method: 'put',
    path: PATH,
    access: MANAGE,
    body: AiCoachChange,
    response: AiCoach,
    errors: ['conflict'],
    handler: async ({ principal, requestId, body: { was, ...body }, log }) => {
      const result = await saveAiCoach(db(), actorOf(principal, requestId), body, was);
      if (result.status === 'changed_meanwhile') {
        throw changedMeanwhile('the coach', result.fields);
      }
      log({ level: 'info', msg: 'ai coach saved', isOn: body.isOn });
      return findAiCoach(db(), principal.organisationId);
    },
  });
}
