import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const schema = JSON.parse(readFileSync('deploy/helm/open-lms/values.schema.json', 'utf8'));
const pattern = new RegExp(schema.properties.config.properties.VIDEO_MAX_BYTES.pattern);

test('the chart refuses a largest video of nothing, which would stop the API', () => {
  for (const value of ['0', '000', '-1', '1.5', '20 GiB']) {
    assert.doesNotMatch(value, pattern);
  }
  for (const value of ['', '1', '21474836480', '83886080000']) {
    assert.match(value, pattern);
  }
});
