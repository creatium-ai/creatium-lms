import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { companyCookie, companyPage } from '../../__tests__/settings.mjs';
import { port } from '../../__tests__/runtime.mjs';
const day = 86400000;
const courses = ['Field notes', 'Lighting a portrait', 'Studio safety'].map((title, i) => ({
  course: { title, id: '92e82ca8-98d9-435e-a496-4d0bd7e45bf' + i },
  enrolmentId: '597253e5-8cb3-44c0-83ef-e890670f535' + i,
  dueAt: new Date(Math.floor(Date.now() / day) * day + day * [1, 2, 0][i] - 1).toISOString(),
  state: i === 0 ? 'in_progress' : 'not_started',
  available: true,
}));
const lesson = await readFile(
  path.resolve(import.meta.dirname, '../../../web/public/entry/sample.html'),
);
const picture = await readFile(
  path.resolve(import.meta.dirname, '../../../web/public/entry/sample.webp'),
);
const requests = [];
const server = createServer((request, response) => {
  if (request.url.startsWith('/learner-api/me/courses?')) {
    const authorized =
      request.headers.cookie?.includes('fictional=one') &&
      request.headers['sec-fetch-site'] === 'same-origin';
    requests.push(Boolean(authorized));
    response.writeHead(authorized ? 200 : 401, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ items: courses }));
  } else if (request.url.endsWith('.webp')) {
    response.writeHead(200, { 'Content-Type': 'image/webp' }).end(picture);
  } else if (request.url.startsWith('/courses/')) {
    response.writeHead(200, { 'Content-Type': 'text/html' }).end(companyPage + lesson);
  } else {
    response.setHeader('Set-Cookie', [
      'fictional=one; HttpOnly; SameSite=Lax; Path=/; Max-Age=600',
      companyCookie,
    ]);
    response
      .writeHead(200, { 'Content-Type': 'text/html' })
      .end(companyPage + '<h1>Learner home</h1>');
  }
});

server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = 'http://127.0.0.1:' + port(server);
const course = address + '/courses/' + courses[0].course.id;

export { requests, server, courses, course, address };
