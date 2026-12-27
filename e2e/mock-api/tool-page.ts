// An outside tool on its own server: the page a launch opens, and the result it sends back. A real
// launch goes by way of the LMS's own address and its signed message, and that is not played here.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { text } from 'node:stream/consumers';
import { complete } from './learning.ts';
import { launchedAs } from './sessions.ts';
import { TOOL_START_PATH } from './tool-launch.ts';

const RESULT_PATH = '/__lti/result';

const page = (title: string, body: string): string =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>` +
  `<meta name="viewport" content="width=device-width"></head><body><main><h1>${title}</h1>` +
  `${body}</main></body></html>`;

/** The tool sends a result: it moves the lesson of this launch, and no other one. */
function record(launch: string, isDone: boolean): string {
  const found = launchedAs(launch);
  const now = new Date().toISOString();
  if (found?.enrolment.attempt) {
    found.enrolment.attempt.lastActivityAt = now;
    if (isDone) {
      complete(found.enrolment, found.enrolment.attempt, now);
    }
  }
  return page('Result sent', '<p>You can close this tab.</p>');
}

const start = (launch: string): string =>
  page(
    'Practice coach',
    `<form method="post" action="${RESULT_PATH}"><input type="hidden" name="launch" value="${launch}">` +
      '<button name="result" value="first">Send a first result</button> ' +
      '<button name="result" value="done">Finish the call</button></form>',
  );

const GUID = /^[0-9a-f-]{36}$/;

/** The tool's own pages. False when the address is not one. */
export function answerTool(req: IncomingMessage, res: ServerResponse, url: URL): boolean {
  const isStart = url.pathname === TOOL_START_PATH;
  if (req.method !== 'POST' || (!isStart && url.pathname !== RESULT_PATH)) {
    return false;
  }
  void text(req).then((form) => {
    const sent = new URLSearchParams(form);
    const launch = sent.get('launch') ?? '';
    const isLaunch = GUID.test(launch);
    res.writeHead(isLaunch ? 200 : 400, { 'content-type': 'text/html; charset=utf-8' });
    if (!isLaunch) {
      res.end();
      return;
    }
    res.end(isStart ? start(launch) : record(launch, sent.get('result') === 'done'));
  });
  return true;
}
