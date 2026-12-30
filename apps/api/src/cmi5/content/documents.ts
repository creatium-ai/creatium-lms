import { type Request, type RequestHandler, type Response } from 'express';
import {
  checkCompanyStorage,
  type Database,
  deleteXapiDocument,
  findXapiDocument,
  holdXapiProfile,
  listXapiDocumentIds,
  saveXapiDocument,
} from '@open-lms/db';
import { type cmi5 } from '@open-lms/standards';
import { ApiError } from '../../errors.js';
import { type FilesOptions } from '../../scorm/content/files.js';
import { type ContentSettings } from '../../scorm/content/settings.js';
import { type Caller, sentOf } from './caller.js';
import { type Asked, askedFor, type Resource } from './document-request.js';
import { documentAfter, sentDocument } from './document-write.js';
import { notValid } from './query.js';

const ownerOf = (resource: Resource, { session }: Caller) => ({
  userId: session.userId,
  registrationId: resource === 'state' ? session.registrationId : null,
});

const scopeOf = ({ registration, grant }: Caller): cmi5.Cmi5DocumentScope => ({
  activityId: grant.activityId,
  actor: registration.actor,
  registration: registration.registration,
});

async function read(db: Database, asked: Asked, res: Response): Promise<void> {
  const owner = ownerOf(asked.resource, sentOf(res).caller);
  if (asked.id === undefined) {
    res.json(await listXapiDocumentIds(db, owner, asked.since));
    return;
  }
  const found = await findXapiDocument(db, owner, asked.id);
  if (!found) {
    throw new ApiError('not_found', 'There is no such document');
  }
  res.set({ ETag: `"${found.etag}"`, 'Last-Modified': found.updatedAt.toUTCString() });
  // Not through `set`, which adds UTF-8 to a text type: the content may have said otherwise.
  res.setHeader('Content-Type', found.contentType);
  res.end(found.content);
}

async function write(
  req: Request,
  res: Response,
  asked: Asked & { id: string },
  { maxStateBytes }: ContentSettings,
): Promise<void> {
  const { resource, id } = asked;
  const sent = await sentDocument(req, res);
  await sentOf(res).change(async (caller, tx) => {
    const owner = ownerOf(resource, caller);
    if (resource === 'agentProfile') {
      await holdXapiProfile(tx, owner.userId);
    }
    const before = await findXapiDocument(tx, owner, id);
    const document = documentAfter(req, asked, { before, sent });
    if (!document) {
      await deleteXapiDocument(tx, owner, id);
      return { answer: undefined };
    }
    if ((await saveXapiDocument(tx, owner, id, document, maxStateBytes)) === 'full') {
      throw new ApiError('payload_too_large', 'The content keeps more documents than allowed');
    }
    return { answer: undefined };
  });
  res.status(204).end();
}

/** The State API or the Agent Profile API, for the launch's own learner, AU and registration. */
export function documents(
  { db, settings }: Pick<FilesOptions, 'db' | 'settings'>,
  resource: Resource,
): RequestHandler {
  return async (req, res) => {
    const asked = askedFor(req, resource, scopeOf(sentOf(res).caller));
    if (req.method === 'GET' || req.method === 'HEAD') {
      await read(db, asked, res);
      return;
    }
    const { id } = asked;
    if (id === undefined) {
      throw notValid(resource === 'state' ? 'stateId' : 'profileId', 'It is needed');
    }
    if (req.method !== 'DELETE') {
      const { caller } = sentOf(res);
      const file = { ...ownerOf(resource, caller), documentId: id };
      // POST may merge two documents. Only the write knows the final size.
      const bytes = req.method === 'PUT' ? Number(req.get('content-length') ?? 1) : 1;
      await checkCompanyStorage(db, caller.session.organisationId, bytes, file);
    }
    await write(req, res, { ...asked, id }, settings);
  };
}
