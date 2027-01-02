import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const schema = JSON.parse(readFileSync('deploy/helm/open-lms/values.schema.json', 'utf8'));
const MOST = {
  DB_POOL_SIZE: 1000,
  DB_CONNECTION_WAIT_SECONDS: 300,
  DB_STATEMENT_LIMIT_SECONDS: 3600,
};

for (const [name, most] of Object.entries(MOST)) {
  test(`the chart takes the same numbers for ${name} as the API`, () => {
    const pattern = new RegExp(schema.properties.config.properties[name].pattern);
    for (let value = 1; value <= most; value += 1) {
      assert.match(String(value), pattern);
    }
    assert.match('', pattern);
    for (const value of ['0', '-1', '1.5', '5s', String(most + 1), String(most * 10)]) {
      assert.doesNotMatch(value, pattern);
    }
  });
}
