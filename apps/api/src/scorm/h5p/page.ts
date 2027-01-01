import { type Express, type Request, type RequestHandler } from 'express';
import { h5pPolicy } from '../content/headers.js';
import { type ContentSettings } from '../content/settings.js';
import { H5P_FILES, H5P_NOTICES, type H5pPlayer } from './player.js';

const PAGE = 'h5p';
/** The page's address from the folder with the files of the package, where content starts. */
export const H5P_HREF = `../${PAGE}`;

const KEEP = 'public, max-age=31536000, immutable';

const head = (title: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>`;

/** The content, with its player. All of it comes from the content origin. */
const playing = ({ folder, results }: H5pPlayer) => `${head('Interactive content')}
    <link rel="license" href="${folder}${H5P_NOTICES}" />
    <script src="${folder}${H5P_FILES.main}"></script>
    <script type="module" src="${results.path}"></script>
  </head>
  <body style="margin: 0">
    <div
      id="h5p"
      data-frame-script="${folder}${H5P_FILES.frame}"
      data-frame-styles="${folder}${H5P_FILES.styles}"
    ></div>
    <p id="h5p-trouble" role="alert" hidden style="padding: 24px; font: 16px/1.5 sans-serif">
      This content could not be shown. Open the lesson again.
    </p>
  </body>
</html>
`;

const OFF = `${head('Interactive content')}
  </head>
  <body style="margin: 0">
    <p style="padding: 24px; font: 16px/1.5 sans-serif">
      Interactive content is not set up on this LMS. Ask the person who runs it.
    </p>
  </body>
</html>
`;

/** The player's own files, which a browser can keep for ever. */
function servePlayer(app: Express, { folder, files, results }: H5pPlayer): void {
  app.get(results.path, (_req, res) => {
    res.set('Cache-Control', KEEP).type('text/javascript').send(results.source);
  });
  app.get(`${folder}*path`, (req, res, next) => {
    const file = files.get(([] as string[]).concat(req.params.path).join('/'));
    if (!file) {
      next();
      return;
    }
    res.set({ 'Cache-Control': KEEP, 'Content-Type': file.contentType }).send(file.body);
  });
}

export interface H5pPages {
  settings: ContentSettings;
  player?: H5pPlayer;
  /** Who may open the page, by where it is: a launch, or the preview of a course. */
  isOpen: Readonly<Record<'s' | 'p', (req: Request) => Promise<boolean>>>;
}

/** The page inside ours that plays H5P content. */
export function mountH5p(app: Express, { settings, player, isOpen }: H5pPages): void {
  const html = player ? playing(player) : OFF;
  const serve =
    (at: 's' | 'p'): RequestHandler =>
    async (req, res, next) => {
      if (!(await isOpen[at](req))) {
        next();
        return;
      }
      res.set('Content-Security-Policy', h5pPolicy(settings)).type('html').send(html);
    };
  if (player) {
    servePlayer(app, player);
  }
  app.get(`/s/:token/${PAGE}`, serve('s'));
  app.get(`/p/:token/${PAGE}`, serve('p'));
}
