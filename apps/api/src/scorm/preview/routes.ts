import { type Express, type Request, type RequestHandler } from 'express';
import { previewerName, previewScormFile, previewScormPackage } from '@open-lms/db';
import { ApiError } from '../../errors.js';
import { readBody } from '../../http/body.js';
import { type FilesOptions, sendFound } from '../content/files.js';
import { pagePolicy } from '../content/headers.js';
import { parseCommit, toPage } from '../content/session.js';
import { lookFor, type PreviewServer } from './let-in.js';

export interface PreviewOptions extends PreviewServer, Pick<FilesOptions, 'store'> {
  /** The page that runs the content, the same as for a learner. */
  html: string;
  logSaves: RequestHandler;
}

const over = () => new ApiError('not_found', 'This preview is over. Open the lesson again.');

/** The page asks once more whenever it is loaded, and nothing was kept of the time before. */
const openSession =
  (server: PreviewOptions): RequestHandler =>
  async (req, res) => {
    const session = await lookFor(server, 'scorm', req, async (tx, pass) => {
      const played = await previewScormPackage(tx, pass);
      const name = await previewerName(tx, pass);
      return played && { ...played, learner: { id: pass.userId, name } };
    });
    if (!session) {
      throw over();
    }
    res.json(toPage({ ...session, base: null, page: 1, finished: false }, server.settings));
  };

/** What the content saves is taken and dropped. The answer is the usual one, so it goes on. */
const takeCommit =
  (server: PreviewOptions): RequestHandler =>
  async (req, res) => {
    if (!(await lookFor(server, 'scorm', req, previewScormPackage))) {
      throw over();
    }
    const { from, calls, end } = parseCommit(await readBody(req, res, 'content'));
    res.json({ applied: from + calls.length, finished: end === 'finish', completed: false });
  };

/** Whether a request's address is that of a preview that is not over. */
export const isPreviewOpen =
  (server: PreviewServer) =>
  async (req: Request): Promise<boolean> =>
    Boolean(await lookFor(server, 'scorm', req, previewScormPackage));

/** Packages as their author sees them in the preview of a course, at addresses of their own. */
export function mountPreview(app: Express, server: PreviewOptions): void {
  const { settings, html, logSaves } = server;
  app.get('/p/:token/', async (req, res, next) => {
    // Without the slash every relative address on the page would miss the token.
    const isPage = req.path.endsWith('/');
    if (!isPage || !(await isPreviewOpen(server)(req))) {
      next();
      return;
    }
    res.set('Content-Security-Policy', pagePolicy(settings)).type('html').send(html);
  });
  app.post('/p/:token/session', logSaves, openSession(server));
  app.post('/p/:token/commit', logSaves, takeCommit(server));
  app.get(
    '/p/:token/f/*path',
    sendFound(server, (req, pathKey) =>
      lookFor(server, 'scorm', req, (tx, pass) => previewScormFile(tx, pass, pathKey)),
    ),
  );
}
