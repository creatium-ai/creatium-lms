import { createServer as createSecureServer } from 'node:https';
import { createRequire } from 'node:module';
const course = '/learner-api/me/courses/one';
const launches = [
  ['/lti/start', 'launch=sample&key=a%2Bb%26c'],
  [course + '/open?lms=demo', ''],
  [course + '/items/two/open', ''],
];
const lesson = `
  <meta name="referrer" content="strict-origin">
  <h1>Lesson</h1>
  ${launches
    .map(
      ([url, body], index) => `
    <form method="post" action="${url}" target="_blank" rel="noopener">
      ${body ? '<input name="launch" value="sample"><input name="key" value="a+b&amp;c">' : ''}
      <button>Start ${index}</button>
    </form>`,
    )
    .join('')}
  <a target="_blank" href="/lti/start">Link</a>
  <script>window.addEventListener('focus', () => fetch('/progress'))</script>`;

// The 303 continues the original HTTP request through Chromium's network service.
const test = createRequire(import.meta.resolve('@playwright/test'));
const playwright = createRequire(test.resolve('playwright'));
const { utils } = playwright('playwright-core/lib/coreBundle');
const tls = utils.generateSelfSignedCertificate();
const plays = [];
const tool = createSecureServer(tls, (request, response) => {
  if (request.url === '/link') {
    return response.writeHead(302, { Location: 'https://tool.test/play' }).end();
  }
  if (request.url === '/file') {
    return response
      .writeHead(200, { 'Content-Disposition': 'attachment; filename="lesson.txt"' })
      .end('Notes');
  }
  if (request.url !== '/play') {
    return response.writeHead(404).end();
  }
  plays.push([request.method, request.headers.host, request.headers.cookie]);
  response
    .writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' })
    .end('<title>Lesson</title><a href="/file" download>Tool</a>');
});

const requests = [];
let reads = 0;
const server = createSecureServer(tls, async (request, response) => {
  if (request.url === '/progress') {
    reads++;
    return response.end();
  }
  if (launches.some(([url]) => request.url === url)) {
    let body = '';
    for await (const chunk of request) {
      body += chunk;
    }
    const { origin, cookie } = request.headers;
    requests.push({ url: request.url, method: request.method, body, origin, cookie });
    if (request.method === 'POST') {
      const location =
        request.url === '/lti/start' ? 'https://tool.test/play' : 'https://link.test/link';
      return response.writeHead(303, { Location: location }).end();
    }
    return response.end('Link');
  }
  response.setHeader('Set-Cookie', 'course=one; HttpOnly; Path=/');
  response.setHeader('Content-Type', 'text/html');
  response.end(lesson);
});

export { server, tool, requests, plays, launches, tls, reads };
