import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(path, 'utf8');
const CHART = 'deploy/helm/open-lms';
const NAME = 'LIBRARY_PACKAGES';

test('library packages stay off in .env.example and Compose unless they are turned on', () => {
  assert.match(read('.env.example'), new RegExp(`^${NAME}=false$`, 'm'));
  const compose = read('deploy/compose/docker-compose.yml');
  const api = compose.slice(compose.indexOf('\n  api:\n'), compose.indexOf('\n  web:\n'));
  assert.ok(api.includes(`\n      ${NAME}: \${${NAME}:-false}\n`));
});

test('the chart takes the setting as a word and leaves it off', () => {
  const { config } = JSON.parse(read(`${CHART}/values.schema.json`)).properties;
  assert.deepEqual(config.properties[NAME], { enum: ['true', 'false'] });
  assert.doesNotMatch(read(`${CHART}/values.yaml`), new RegExp(`^\\s*${NAME}:`, 'm'));
});
