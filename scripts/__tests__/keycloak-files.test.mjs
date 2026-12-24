import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(path, 'utf8');
const scripts = readdirSync('deploy/keycloak').filter((name) => name.endsWith('.sh'));
const images = ['deploy/docker/keycloak.Dockerfile', 'deploy/one-container/Dockerfile'].map(read);

test('both images and Compose hold every Keycloak script', () => {
  const compose = read('deploy/compose/docker-compose.yml');
  assert.ok(scripts.length > 0);
  for (const name of scripts) {
    const copy = new RegExp(`^COPY .*deploy/keycloak/${name} .*/opt/keycloak/bin/$`, 'm');
    for (const image of images) assert.match(image, copy);
    const mount = `../keycloak/${name}:/opt/keycloak/bin/${name}:ro`;
    assert.ok(compose.includes(`\n      - ${mount}\n`), name);
  }
});

test('both images and Compose hold the whole theme, the mail part included', () => {
  for (const image of images) {
    assert.match(image, /^COPY deploy\/keycloak\/themes \/opt\/keycloak\/themes$/m);
  }
  const mount = '../keycloak/themes/open-lms:/opt/keycloak/themes/open-lms:ro';
  assert.ok(read('deploy/compose/docker-compose.yml').includes(`\n      - ${mount}\n`));
});
