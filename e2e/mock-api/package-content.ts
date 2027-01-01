// Packages the mock API plays: a small page in place of a course's real content. Like the real
// one it saves by itself, under the address its launch gave, and a SCORM one tells the page
// around it how it is doing. Nothing it does goes through the web app.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { MockEnrolment } from './courses.ts';
import { MOCK_API_PORT } from './personas.ts';
import { launchedAs } from './sessions.ts';

/** What the author of a course looks at, by an id made up for it. What it saves is dropped. */
const previewed = new Map<string, string>();

/** Where a package plays in the preview of a course. */
export function previewAddress(title: string, kind: 'scorm' | 'cmi5'): string {
  const id = randomUUID();
  previewed.set(id, title);
  return `http://localhost:${MOCK_API_PORT}/__packages/${id}/${kind}`;
}

const ADDRESS = /^\/__packages\/([0-9a-f-]{36})\/(scorm|cmi5|save)$/;

/** The pages of a content package, below the folder its launch gave. */
const PLAIN = /^\/__packages\/([0-9a-f-]{36})\/f\/(.+)$/;
const PLAIN_PAGES: Readonly<Record<string, string>> = {
  'index.html': 'Bring your badge',
  'site/parking.html': 'Park behind the hall',
};

// Runs in the content's page, so it is plain script. "Read on" is kept until the next save.
const SCRIPT = `
  const { reports, start } = document.body.dataset;
  const STOPPED = { launch_superseded: 'superseded', not_enrolled: 'not_allowed', not_found: 'not_allowed' };
  let progress = Number(start);
  let saved = progress;
  let waits = false;
  const say = (message) => {
    if (reports === 'yes') parent.postMessage({ source: 'open-lms-scorm', ...message }, '*');
  };
  const show = () => {
    document.querySelector('output').textContent = 'Page ' + (Math.round(progress * 10) + 1) + ' of 11';
  };
  async function save(finish, leaving, complete) {
    const body = JSON.stringify({ progress, finish, complete });
    const sent = progress;
    const answer = await fetch('save', { method: 'POST', body, keepalive: leaving }).catch(() => null);
    if (answer === null || answer.status >= 500) {
      if (!waits) say({ event: 'waiting' });
      waits = true;
      say({ event: 'stopped', reason: 'offline' });
      setTimeout(() => save(finish, false, complete), 500);
      return;
    }
    if (!answer.ok) {
      const { error } = await answer.json();
      say({ event: 'stopped', reason: STOPPED[error.code] ?? 'refused', unsaved: true });
      return;
    }
    saved = sent;
    waits = false;
    say({ event: finish ? 'finished' : 'saved', ...(complete && { completed: true }) });
  }
  const turn = () => { progress = Math.min(1, Math.round(progress * 10 + 1) / 10); show(); };
  document.querySelector('#read').onclick = turn;
  document.querySelector('#save').onclick = () => { turn(); save(false, false); };
  document.querySelector('#finish').onclick = () => { progress = 1; show(); save(true, false); };
  // Plenty of real courses say that they are done and never that they have finished.
  document.querySelector('#complete').onclick = () => { progress = 1; show(); save(false, false, true); };
  // Not pagehide: plenty of real courses know only this one, and browsers block it by default.
  addEventListener('unload', () => { if (saved !== progress) save(false, true); });
  show();
  say({ event: 'ready' });
`;

const STYLE = `
  body { margin: 0; font: 16px/1.5 system-ui; color: #1c1c1c; background: #fff }
  main { padding: 16px; display: grid; gap: 12px; justify-items: start }
  h1 { margin: 0; font-size: 22px } p { margin: 0 }
  button { min-height: 44px; min-width: 44px; padding: 0 16px; font: inherit }
`;

interface Shown {
  title: string;
  start: number;
}

const page = ({ title, start }: Shown, reports: boolean): string =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>` +
  `<meta name="viewport" content="width=device-width"><style>${STYLE}</style></head>` +
  `<body data-reports="${reports ? 'yes' : 'no'}" data-start="${start}"><main>` +
  `<h1>The lesson itself</h1><p>Stands in for the content of a package.</p><output></output>` +
  `<button id="read">Read on</button><button id="save">Read on and save</button>` +
  `<button id="complete">Complete and go on</button>` +
  `<button id="finish">Finish the lesson</button></main><script>${SCRIPT}</script></body></html>`;

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

const refuse = (res: ServerResponse, status: number, code: string): void =>
  send(res, status, { error: { code } });

interface Work {
  progress: number;
  finish: boolean;
  /** Done, while the content goes on. */
  complete?: boolean;
}

function keep(enrolment: MockEnrolment, { progress, finish, complete }: Work): void {
  const now = new Date().toISOString();
  const { attempt } = enrolment;
  if (attempt === null) {
    return;
  }
  attempt.lastActivityAt = now;
  attempt.progress = Math.max(attempt.progress, progress);
  if (finish || complete) {
    attempt.completedAt ??= now;
    enrolment.completedAt ??= now;
  }
}

async function save(req: IncomingMessage, res: ServerResponse, launchId: string): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  const found = launchedAs(launchId);
  if (previewed.has(launchId)) {
    send(res, 200, { ok: true });
  } else if (found === null) {
    refuse(res, 409, 'launch_superseded');
  } else if (found.session.failSaves > 0) {
    found.session.failSaves -= 1;
    refuse(res, 500, 'internal');
  } else if (found.enrolment.removed) {
    refuse(res, 403, 'not_enrolled');
  } else {
    keep(found.enrolment, JSON.parse(Buffer.concat(chunks).toString('utf8')) as Work);
    send(res, 200, { ok: true });
  }
}

function shownAt(launchId: string): Shown | null {
  const title = previewed.get(launchId);
  if (title !== undefined) {
    return { title, start: 0 };
  }
  const found = launchedAs(launchId);
  return (
    found && {
      title: found.enrolment.course.title,
      start: found.enrolment.attempt?.progress ?? 0,
    }
  );
}

/** One page of a content package. It has no script, as it has nothing to report. */
const plainPage = (path: string): string =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${path}</title>` +
  `<meta name="viewport" content="width=device-width"><style>${STYLE}</style></head>` +
  `<body><main><h1>${PLAIN_PAGES[path]}</h1><p>A page of a content package.</p></main></body></html>`;

function answerPlainPage(res: ServerResponse, launchId: string, path: string): void {
  if (shownAt(launchId) === null || PLAIN_PAGES[path] === undefined) {
    refuse(res, 404, 'not_found');
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(plainPage(path));
}

/** Answers what a launched package asks for. False when the address is not one of its. */
export function answerPackage(req: IncomingMessage, res: ServerResponse, url: URL): boolean {
  const [, pagesOf, path] = PLAIN.exec(url.pathname) ?? [];
  if (pagesOf !== undefined) {
    answerPlainPage(res, pagesOf, path);
    return true;
  }
  const [, launchId, what] = ADDRESS.exec(url.pathname) ?? [];
  if (launchId === undefined) {
    return false;
  }
  if (what === 'save') {
    void save(req, res, launchId);
    return true;
  }
  const shown = shownAt(launchId);
  if (shown === null) {
    refuse(res, 404, 'not_found');
    return true;
  }
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'permissions-policy': 'unload=*',
  });
  res.end(page(shown, what === 'scorm'));
  return true;
}
