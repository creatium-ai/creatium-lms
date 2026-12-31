import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { stopInTurn } from '../../deploy/one-container/stop-in-turn.mjs';

const NAMES = ['caddy', 'files', 'api', 'keycloak', 'web'];

/** Services that end so long after they are told, or never, and when each of them was told. */
function services(endsAfter) {
  const begun = Date.now();
  const told = {};
  const all = NAMES.map((name) => {
    let end;
    const ended = new Promise((resolve) => (end = resolve));
    return { name, ended, end };
  });
  const tell = ({ name, end }) => {
    told[name] = Date.now() - begun;
    if (endsAfter[name] !== undefined) setTimeout(end, endsAfter[name]);
  };
  return { all, told, tell };
}

const QUICK = { caddy: 10, web: 100, api: 100, files: 10, keycloak: 10 };

test('each service is told once those that need it have ended', async () => {
  const { all, told, tell } = services(QUICK);
  await stopInTurn(all, tell);
  assert.ok(told.caddy < 90 && told.web < 90, JSON.stringify(told));
  assert.ok(told.api >= 90 && told.api < 2000, JSON.stringify(told));
  assert.ok(told.files >= told.api + 90 && told.keycloak >= told.api + 90, JSON.stringify(told));
  assert.ok(told.files < 2000, JSON.stringify(told));
});

test('a long upload does not keep the others from being told in time', async () => {
  const { all, told, tell } = services({ files: 10, keycloak: 10 });
  const alive = setInterval(() => undefined, 1000);
  await stopInTurn(all, tell).finally(() => clearInterval(alive));
  assert.ok(told.api >= 2900 && told.api < 4500, JSON.stringify(told));
  assert.ok(told.files >= 6900 && told.files < 8500, JSON.stringify(told));
});

test('a service that never started is not waited for', async () => {
  const { all, told, tell } = services(QUICK);
  await stopInTurn(
    all.filter(({ name }) => name === 'files'),
    tell,
  );
  assert.deepEqual(Object.keys(told), ['files']);
  assert.ok(told.files < 2000, JSON.stringify(told));
});

test('the image holds every file that its start file imports, and names each service it starts', () => {
  const start = readFileSync('deploy/one-container/start.mjs', 'utf8');
  const dockerfile = readFileSync('deploy/one-container/Dockerfile', 'utf8');
  for (const [, file] of start.matchAll(/from '\.\/([^']+)'/g)) {
    assert.match(dockerfile, new RegExp(String.raw`^COPY .*deploy/one-container/${file} `, 'm'));
  }
  const started = [...start.matchAll(/\brun\(\s*'([a-z]+)'/g)].map(([, name]) => name);
  assert.deepEqual(started.toSorted(), NAMES.toSorted());
});
