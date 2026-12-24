import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const theme = 'deploy/keycloak/themes/open-lms/login';
const properties = readFileSync(`${theme}/theme.properties`, 'utf8');
/** The files a page loads, by the property that names them. */
const loaded = (property) => properties.match(new RegExp(`^${property}=(.*)$`, 'm'))[1].split(' ');

const contentHash = (file) => {
  // A Windows checkout may have other line endings, and must give the same hash.
  const text = readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  return createHash('sha256').update(text).digest('hex').slice(0, 8);
};

for (const [property, folder] of [
  ['styles', 'css'],
  ['scripts', 'js'],
]) {
  for (const name of readdirSync(`${theme}/resources/${folder}`)) {
    test(`a changed ${name} gets a new address, so no browser shows its old copy`, () => {
      const expected = `${folder}/${name}?v=${contentHash(`${theme}/resources/${folder}/${name}`)}`;
      const actual = loaded(property).find((file) => file.split('?')[0] === `${folder}/${name}`);
      assert.equal(actual, expected, `${theme}/theme.properties must have ${expected}`);
    });
  }
}
