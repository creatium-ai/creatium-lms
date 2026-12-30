// .env.example is the list of settings the guides point to. Compose and the chart take what is in it.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { URL } from 'node:url';

// Reuse the YAML parser from the web app's deployment test.
const { parse } = createRequire(new URL('../../apps/web/package.json', import.meta.url))('yaml');
const CHART = 'deploy/helm/open-lms';
// A checkout on Windows can have CRLF at the ends of lines.
const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const composeText = read('deploy/compose/docker-compose.yml');
const { services } = parse(composeText, { merge: true });

// A line that sets a name, or would without its #. Not a sentence that names one with a value.
const LINE = /^(?:# )?([A-Z][A-Z0-9_]*)=(?:"[^"]*"|\S*)$/gm;
const example = read('.env.example');
const listed = [...example.matchAll(LINE)].map(([, name]) => name);

const NOT_IN_COMPOSE = {
  COMPOSE_PROFILES: 'Compose reads it by itself',
  CONTEXT_LAUNCH: 'signed launches are not offered to a deployment yet',
};
const NOT_IN_CHART = {
  S3_ANONYMOUS: 'only the file store that comes with Compose takes requests without a key',
  CONNECTOR_SECRETS_KEY_FILE: 'the API Secret holds the key itself',
  CONNECTOR_SECRETS_PREVIOUS_KEY_FILE: 'the API Secret holds the key itself',
};
/** An exception covers its name, and the names that go on from it. */
const isOne = (exceptions, name) =>
  Object.keys(exceptions).some((one) => name === one || name.startsWith(`${one}_`));

/** Settings for a tool on a developer's own machine, by the comment above them. */
const forDevelopers = new Set(
  [...example.matchAll(/^# .*while developing.*\n(?:# )?([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]),
);

/** Ready-made apps are one pair of names for each service, and the comment lists the services. */
const APP = /^CONNECTOR_APP_([A-Z_]+)_(?:ID|SECRET)$/;
const isListed = (name) => {
  const app = APP.exec(name)?.[1];
  return listed.includes(name) || (app && new RegExp(`\\b${app}\\b`).test(example));
};

test('.env.example has every setting that Compose reads from .env', () => {
  const asked = new Set(
    [...composeText.matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)].map(([, name]) => name),
  );
  assert.ok(asked.size > 80);
  assert.deepEqual(
    [...asked].filter((name) => !isListed(name)),
    [],
  );
});

/** What .env.example lists and Compose does not take. Compose gives some a value of its own. */
const leftOutByCompose = listed.filter(
  (name) =>
    !forDevelopers.has(name) && !new RegExp(`\\$\\{${name}\\b|^ +${name}: `, 'm').test(composeText),
);

/** The names the chart's own list for the API Secret holds. One that ends in _* stands for several. */
function inSecret(name) {
  const values = read(`${CHART}/values.yaml`);
  const start = values.indexOf('\n# Name of a pre-created API Secret');
  const text = values.slice(start, values.indexOf('\nexistingSecret:', start));
  return [...text.matchAll(/\b[A-Z][A-Z0-9_]+\b\*?/g)].some(([one]) =>
    one.endsWith('_*') ? name.startsWith(one.slice(0, -1)) : name === one,
  );
}

/** What Compose gives to the API or the web app, and the chart does not take. */
function leftOutByChart() {
  const { config, desktopTest } = JSON.parse(read(`${CHART}/values.schema.json`)).properties;
  const templates = ['_helpers.tpl', 'configmap.yaml', 'deployment.yaml']
    .map((file) => read(`${CHART}/templates/${file}`))
    .join('\n');
  const given = new Set(
    [services.api, services.web].flatMap((one) => Object.keys(one.environment)),
  );
  return listed.filter(
    (name) =>
      given.has(name) &&
      !(name in config.properties) &&
      // The web template renders these keys in a loop, so their names never appear there.
      !(name in desktopTest.properties && templates.includes('.root.Values.desktopTest')) &&
      !inSecret(name) &&
      !new RegExp(`\\b${name}\\b`).test(templates),
  );
}

test('Compose takes every setting in .env.example', () => {
  assert.deepEqual(
    leftOutByCompose.filter((name) => !isOne(NOT_IN_COMPOSE, name)),
    [],
  );
});

test('the chart takes every setting that Compose gives to the API or the web app', () => {
  assert.deepEqual(
    leftOutByChart().filter((name) => !isOne(NOT_IN_CHART, name)),
    [],
  );
});

test('every exception is still needed', () => {
  const unused = (exceptions, names) =>
    Object.keys(exceptions).filter((one) => !names.some((name) => isOne({ [one]: '' }, name)));
  assert.deepEqual(unused(NOT_IN_COMPOSE, leftOutByCompose), []);
  assert.deepEqual(unused(NOT_IN_CHART, leftOutByChart()), []);
});
