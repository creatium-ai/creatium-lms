import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// A checkout on Windows can have CRLF at the ends of lines.
const read = (path) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
const CHART = 'deploy/helm/open-lms';
const NAME = 'CREATIUM_API_URL';
const setting = JSON.parse(read(`${CHART}/values.schema.json`)).properties.config.properties[NAME];

test('the chart takes the address of Creatium the way the API reads it', () => {
  const pattern = new RegExp(setting.pattern);
  for (const value of [
    '',
    'https://creatium.com',
    'https://gateway.creatium.com/studio-mcp/api/v1',
    'https://gateway.test.creatium.com/api/v1/',
  ]) {
    assert.match(value, pattern);
  }
  // The key is sent there. The API turns Creatium off for each of these.
  for (const value of [
    'gateway.creatium.com',
    'http://gateway.creatium.com/api',
    'https://creatium.com.example.test/api',
    'https://notcreatium.com/api',
    'https://gateway.creatium.com:8443/api',
    'https://user:pass@gateway.creatium.com/api',
  ]) {
    assert.doesNotMatch(value, pattern);
  }
});

test('the chart shows the address under config and leaves it out by default', () => {
  const values = read(`${CHART}/values.yaml`);
  const shown = values.slice(values.indexOf('\nconfig:\n'), values.indexOf('\ntopologySpread'));
  assert.match(shown, new RegExp(`^  # ${NAME}: `, 'm'));
  assert.doesNotMatch(values, new RegExp(`^\\s*${NAME}:`, 'm'));
});

test('the guide says where the address goes with Helm', () => {
  assert.match(read('docs/creatium.md'), new RegExp(`\`config\\.${NAME}\``));
});

const helm = spawnSync('helm', ['version'], { stdio: 'ignore' }).status === 0;

test('the chart gives the address to the API only', { skip: !helm && 'no helm' }, () => {
  const address = 'https://gateway.test.creatium.com/api/v1';
  const set = ['--set-string', `config.${NAME}=${address}`];
  const { status, stdout, stderr } = spawnSync('helm', ['template', 'open-lms', CHART, ...set], {
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(status, 0, stderr);
  const maps = stdout.split(/^---$/m).filter((part) => /^kind: ConfigMap$/m.test(part));
  const of = (component) => maps.find((part) => part.includes(`name: open-lms-${component}\n`));
  assert.ok(of('api').includes(address));
  assert.ok(!of('web').includes(NAME));
});
