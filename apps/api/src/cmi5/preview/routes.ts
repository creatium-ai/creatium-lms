import { type Express, type Request, type RequestHandler, type Response } from 'express';
import { previewCmi5File, previewCmi5Package } from '@open-lms/db';
import { cmi5 } from '@open-lms/standards';
import { ApiError } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { type FilesOptions, sendFound } from '../../scorm/content/files.js';
import { logRequests } from '../../scorm/content/log-requests.js';
import { lookFor, type PreviewServer } from '../../scorm/preview/let-in.js';
import { askedFor, type Resource } from '../content/document-request.js';
import { documentAfter, sentDocument } from '../content/document-write.js';
import { notValid } from '../content/query.js';
import { xapiEndpoint } from '../content/routes.js';
import { askedStatement, noSuchStatement, takePosted, takePut } from '../content/statements.js';
import { fromAnywhere } from '../content/xapi-headers.js';
import { documentRecord, JSON_TYPE } from '../records.js';
import { type Seen, seenIn } from './seen.js';

interface PreviewOptions extends PreviewServer, Pick<FilesOptions, 'store'> {
  log: Log;
}

const OVER = 'This preview is over. Open the lesson again.';

const seenOf = (res: Response): Seen => res.locals.seen as Seen;

/** The launch that a request's address is of, while its author may still look at it. */
const lookAt = (server: PreviewServer, req: Request) =>
  lookFor(server, 'cmi5-records', req, async (tx, pass) => {
    const played = await previewCmi5Package(tx, pass);
    return played && { launchId: pass.launchId, seen: seenIn(pass, played, server.settings) };
  });

/**
 * Gives the content its token. The address already says who looks, so the token only shows an author
 * that the content sends one, as it has to for learners.
 */
const answerFetch =
  (server: PreviewServer): RequestHandler =>
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).set('Allow', 'POST').end();
      return;
    }
    const found = await lookAt(server, req);
    // cmi5 has a refusal be a 200 with a code (8.2.3).
    res.json(
      found
        ? { 'auth-token': Buffer.from(`${found.launchId}:preview`).toString('base64') }
        : { 'error-code': '1', 'error-text': OVER },
    );
  };

const letIn =
  (server: PreviewServer): RequestHandler =>
  async (req, res, next) => {
    const sent = cmi5.cmi5AuthorizationGrantId(req.get('authorization'));
    const found = sent === undefined ? undefined : await lookAt(server, req);
    if (!found || found.launchId !== sent) {
      throw new ApiError('unauthenticated', OVER);
    }
    res.locals.seen = found.seen;
    next();
  };

/** The launch data, which content reads first, is the only document there is. */
function read(res: Response, resource: Resource, id: string | undefined): void {
  const { stateId, document } = seenOf(res).data;
  if (id === undefined) {
    res.json(resource === 'state' ? [stateId] : []);
    return;
  }
  if (resource !== 'state' || id !== stateId) {
    throw new ApiError('not_found', 'There is no such document');
  }
  const text = Buffer.from(JSON.stringify(document));
  const { content, contentType, etag } = documentRecord(text, JSON_TYPE);
  res.set({ ETag: `"${etag}"`, 'Last-Modified': new Date().toUTCString() });
  res.setHeader('Content-Type', contentType);
  res.end(content);
}

/**
 * Bookmarks and the like: none is there, as on a first visit, and what is written is dropped. A write
 * is refused as on that visit. None gets here for the launch data, which only the LMS writes.
 */
const documents =
  (resource: Resource): RequestHandler =>
  async (req, res) => {
    const { activityId, agent: actor, registration } = seenOf(res).data;
    const asked = askedFor(req, resource, { activityId, actor, registration });
    const { id } = asked;
    if (req.method === 'GET' || req.method === 'HEAD') {
      read(res, resource, id);
      return;
    }
    if (id === undefined) {
      throw notValid(resource === 'state' ? 'stateId' : 'profileId', 'It is needed');
    }
    documentAfter(req, asked, { before: undefined, sent: await sentDocument(req, res) });
    res.status(204).end();
  };

const drop = async (): Promise<void> => undefined;

/** Nothing is kept, so nothing can be read back. */
const getStatement: RequestHandler = (req) => {
  askedStatement(req);
  throw noSuchStatement();
};

/** cmi5 packages as their author sees them in the preview of a course: nothing they say is kept. */
export function mountCmi5Preview(app: Express, server: PreviewOptions): void {
  const { log } = server;
  app.get(
    '/p/:token/cmi5/*path',
    sendFound(server, (req, pathKey) =>
      lookFor(server, 'cmi5-files', req, (tx, pass) => previewCmi5File(tx, pass, pathKey)),
    ),
  );
  // The address of either holds the secret, so no line has it.
  app.all(
    '/p/:token/fetch',
    fromAnywhere,
    logRequests(log, () => 'cmi5 preview fetch'),
    answerFetch(server),
  );
  const endpoint = xapiEndpoint({
    log: logRequests(log, ({ method }) => `${method} cmi5 preview`),
    allow: letIn(server),
    statements: { get: getStatement, post: takePosted(drop), put: takePut(drop) },
    documents,
  });
  app.use('/p/:token/xapi', endpoint);
}
