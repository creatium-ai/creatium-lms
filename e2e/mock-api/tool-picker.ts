import type { IncomingMessage, ServerResponse } from 'node:http';
import type { LtiTool } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { permissionsNow, send } from './people.ts';
const picks = new Map<string, { token: string; key: string; chosen: boolean }>();
const startPath = '/lti/start';
const returned = '/lti/return';
const beginPath = /^\/lti-tools\/([^/]+)\/choices$/;
const pollPath = /^\/lti-choices\/([^/]+)$/;

export const browserPath = (path: string) => [startPath, returned].includes(path);
export const pickerPath = (path: string) =>
  browserPath(path) || beginPath.test(path) || pollPath.test(path);
function result(id: string, token: string): Answer {
  const pick = picks.get(id);
  if (pick?.token !== token) {
    return failure('not_found');
  }
  return {
    status: 200,
    body: pick.chosen
      ? {
          status: 'chosen',
          title: 'Reading maps',
          url: 'https://coach.example.org/lti/launch/maps',
        }
      : { status: 'waiting' },
  };
}

export function picker(req: IncomingMessage, url: URL, token: string, tools: LtiTool[]): Answer {
  const toolId = beginPath.exec(url.pathname)?.[1];
  const id = pollPath.exec(url.pathname)?.[1];
  if (toolId || id) {
    if (!permissionsNow(token).includes('courses.manage')) {
      return failure('forbidden');
    }
    if (id) {
      return result(id, token);
    }
    if (!tools.some((tool) => tool.id === toolId && tool.deepLinkUrl)) {
      return failure('not_found');
    }
    const launchId = crypto.randomUUID();
    const startKey = crypto.randomUUID();
    picks.set(launchId, { token, key: startKey, chosen: false });
    return {
      status: 200,
      body: { launchId, startKey, startUrl: 'http://' + req.headers.host + startPath },
    };
  }

  return failure('not_found');
}
export async function browser(req: IncomingMessage, res: ServerResponse, url: URL) {
  let body = '';
  for await (const chunk of req) {
    body += String(chunk);
  }
  const form = new URLSearchParams(body);
  const id = form.get('launch') ?? '';
  const pick = picks.get(id);
  if (!pick || pick.key !== form.get('key')) {
    return send(res, failure('not_found'));
  }
  res.setHeader('Content-Type', 'text/html');
  if (url.pathname === returned) {
    pick.chosen = true;
    res.end('<script>window.close()</script>');
  } else {
    res.end(
      '<form method="post" action="/lti/return"><input type="hidden" name="launch" value="' +
        id +
        '"><input type="hidden" name="key" value="' +
        pick.key +
        '"><button>Reading maps</button></form>',
    );
  }
  return;
}
