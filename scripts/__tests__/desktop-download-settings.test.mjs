import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(path, 'utf8').replaceAll('\r', '');
const chart = 'deploy/helm/open-lms';
const settings = {
  DESKTOP_DOWNLOADS_URL: 'https://files.example.test/desktop/',
  DESKTOP_RELEASE: JSON.stringify({ payload: 'sample', signature: 'fixture' }),
  DESKTOP_PUBLIC_KEY: 'sample-public-key',
};

test('Compose forwards each optional desktop setting to web and the example leaves it off', () => {
  const example = read('.env.example');
  const compose = read('deploy/compose/docker-compose.yml');
  const web = compose.split('\n  web:\n')[1].split('\n    depends_on:')[0];
  for (const name of Object.keys(settings)) {
    assert.ok(example.includes(`\n# ${name}=\n`), name);
    assert.ok(!example.includes(`\n${name}=`), name);
    assert.ok(web.includes(`\n      ${name}: \${${name}:-}\n`), name);
  }
});

test('the chart accepts all three signed-release settings as optional strings for web', () => {
  const config = JSON.parse(read(`${chart}/values.schema.json`)).properties.config;
  const values = read(`${chart}/values.yaml`).split('\nconfig:\n')[1];
  const web = read(`${chart}/templates/_helpers.tpl`).split('\nAPI_BASE_URL:')[1];
  for (const name of Object.keys(settings)) {
    assert.equal(config.properties[name].type, 'string');
    assert.ok(!config.required.includes(name), name);
    assert.ok(values.includes(`\n  # ${name}: `), name);
    assert.ok(
      web.includes(`{{- with .root.Values.config.${name} }}\n${name}: {{ . | quote }}`),
      name,
    );
  }
});

test('only the web service receives staging settings, while the API can verify releases', () => {
  const compose = read('deploy/compose/docker-compose.yml');
  const api = compose.split('\n  api:\n')[1].split('\n  web:\n')[0];
  const web = compose.split('\n  web:\n')[1].split('\n    depends_on:')[0];
  const schema = JSON.parse(read(`${chart}/values.schema.json`)).properties;
  const template = read(`${chart}/templates/_helpers.tpl`);
  for (const name of Object.keys(settings)) {
    assert.ok(api.includes(`\n      ${name}: \${${name}:-}\n`), name);
  }
  const staging = Object.keys(schema.desktopTest.properties);
  assert.ok(staging.includes('DESKTOP_TEST_ORIGIN'));
  for (const name of staging) {
    assert.ok(web.includes(`\n      ${name}: \${${name}:-}\n`), name);
    assert.ok(!api.includes(name), name);
    assert.ok(!schema.config.properties[name], name);
  }
  assert.ok(template.split('\nAPI_BASE_URL:')[1].includes('.root.Values.desktopTest'));
});

const helm = spawnSync('helm', ['version'], { stdio: 'ignore' }).status === 0;
function webConfig(config) {
  const out = spawnSync('helm', ['template', 'open-lms', chart, '-f', '-'], {
    input: JSON.stringify({ config }),
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(out.status, 0, out.stderr);
  const web = out.stdout
    .split(/^---$/m)
    .find((part) => /^kind: ConfigMap$/m.test(part) && part.includes('name: open-lms-web\n'));
  assert.ok(web);
  return web;
}

test('Helm preserves quoted release JSON and omits unconfigured settings', { skip: !helm }, () => {
  const off = webConfig({});
  const configured = webConfig(settings);
  for (const [name, value] of Object.entries(settings)) {
    assert.ok(!off.includes(name), name);
    assert.ok(configured.includes(`${name}: ${JSON.stringify(value)}`), name);
  }
});
