import express, { type Express, type Request, type RequestHandler } from 'express';
import { type Database, findScormAttemptId, findScormFile, readOnly } from '@open-lms/db';
import { mountCmi5 } from '../../cmi5/content/routes.js';
import { mountCmi5Preview } from '../../cmi5/preview/routes.js';
import { errorHandler, notFound } from '../../http/error-handler.js';
import { assignRequestId, type Log } from '../../http/request-context.js';
import { type SecretBox } from '../../modules/secrets/secret-box.js';
import { type ObjectStore } from '../../storage/object-store.js';
import { mountH5p } from '../h5p/page.js';
import { type H5pPlayer } from '../h5p/player.js';
import { isPreviewOpen, mountPreview } from '../preview/routes.js';
import { addressOf } from './address.js';
import { atMostAtOnce } from './at-once.js';
import { serveFile } from './files.js';
import { commonHeaders, pagePolicy } from './headers.js';
import { logRequests } from './log-requests.js';
import { noteOpened } from './opened.js';
import { type PlayerScript } from './player-script.js';
import { commitSession, openSession } from './session.js';
import { type ContentSettings } from './settings.js';

export interface ContentAppOptions {
  db: Database;
  store: ObjectStore;
  settings: ContentSettings;
  player: PlayerScript;
  /** Plays H5P content. Left out on an install without one. */
  h5p?: H5pPlayer;
  log: Log;
  /** Opens the addresses of packages in the preview of a course. */
  box?: SecretBox;
}

// A page that is going away sends each of its last saves without waiting for the one before, and
// its content may commit and finish after that. The last must not be the one that is refused.
const REQUESTS_AT_ONCE = 8;

const page = ({ path }: PlayerScript, { webOrigin }: ContentSettings) => `<!doctype html>
<html lang="en" data-web-origin="${webOrigin}">
  <head>
    <meta charset="utf-8" />
    <title>Course content</title>
    <script type="module" src="${path}"></script>
  </head>
  <body></body>
</html>
`;

const saveLine = (req: Request): string =>
  req.path.endsWith('/commit') ? 'scorm commit' : 'scorm session';

const servePlayer =
  ({ source }: PlayerScript): RequestHandler =>
  (_req, res) => {
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.type('text/javascript').send(source);
  };

/** Whether a request's address is that of a launch that can still be opened. */
const launchChecker =
  ({ db, settings }: ContentAppOptions) =>
  async (req: Request): Promise<boolean> => {
    const address = addressOf(settings, req);
    return address !== undefined && (await findScormAttemptId(db, address)) !== undefined;
  };

/**
 * What the content origin serves: packages' files, the page that runs the SCORM ones, and the
 * endpoints they save through. No route of the API is here, and no request to it carries a sign-in,
 * so the most a package's scripts can reach is what is on their own origin: with a host name for
 * each package, launches of that package alone.
 */
export function createContentApp(options: ContentAppOptions): Express {
  const { db, store, settings, player, log, box } = options;
  const app = express();
  app.disable('x-powered-by');
  app.use(assignRequestId, commonHeaders);
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.get(player.path, servePlayer(player));
  const html = page(player, settings);
  const sessions = { db, settings, log, atOnce: atMostAtOnce(REQUESTS_AT_ONCE) };
  const isLaunch = launchChecker(options);
  app.get('/s/:token/', async (req, res, next) => {
    // Without the slash every relative address on the page would miss the token.
    if (!req.path.endsWith('/') || !(await isLaunch(req))) {
      next();
      return;
    }
    res.set('Content-Security-Policy', pagePolicy(settings)).type('html').send(html);
  });
  const logSaves = logRequests(log, saveLine);
  app.post('/s/:token/session', logSaves, openSession(sessions));
  app.post('/s/:token/commit', logSaves, commitSession(sessions));
  app.get('/s/:token/f/*path', serveFile(options, findScormFile, noteOpened(db, log)));
  const preview = { read: readOnly(() => db), box, settings, store };
  mountPreview(app, { ...preview, html, logSaves });
  const isOpen = { s: isLaunch, p: isPreviewOpen(preview) };
  mountH5p(app, { settings, player: options.h5p, isOpen });
  mountCmi5(app, options);
  mountCmi5Preview(app, { ...preview, log });
  app.use(notFound);
  app.use(errorHandler(log));
  return app;
}
