import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Google's own limits, checked first so a long text does not fail after the upload. */
const LIMITS = { title: 30, short: 80, full: 4000 };
const NEEDED = [...Object.keys(LIMITS), 'email', 'language'];
const NAMES = {
  icon: /^icon\.png$/,
  featureGraphic: /^feature\.png$/,
  phoneScreenshots: /^phone-\d+\.png$/,
};

function check(page) {
  for (const part of NEEDED) {
    if (typeof page[part] !== 'string' || page[part].trim() === '') {
      throw new Error(`page.json has no "${part}".`);
    }
  }
  for (const [part, most] of Object.entries(LIMITS)) {
    if ([...page[part]].length > most) {
      throw new Error(`"${part}" in page.json is longer than ${most} characters.`);
    }
  }
}

const inOrder = (a, b) => a.localeCompare(b, 'en', { numeric: true });

/** The page of the app in the store, from a folder: page.json and its pictures. */
export function readPage(folder) {
  const file = join(folder, 'page.json');
  if (!existsSync(file)) {
    throw new Error('STORE_PAGE must contain page.json.');
  }
  const page = JSON.parse(readFileSync(file, 'utf8'));
  if (page.language === undefined && page.makeDefault !== true) {
    page.language = 'en-US';
  }
  check(page);
  const files = readdirSync(folder).sort(inOrder);
  const pictures = {};
  for (const [type, name] of Object.entries(NAMES)) {
    const found = files.filter((file) => name.test(file));
    // A kind of picture that is not in the folder stays as it is in the store.
    if (found.length > 0) {
      pictures[type] = found.map((file) => readFileSync(join(folder, file)));
    }
  }
  return { ...page, pictures };
}
