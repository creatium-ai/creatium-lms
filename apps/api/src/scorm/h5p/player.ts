import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadH5pScript, type PlayerScript, versionOf } from '../content/player-script.js';
import { contentTypeOf } from '../package/content-types.js';

/** What plays H5P content: the player's own files, and our script that passes its results on. */
export interface H5pPlayer {
  /** Where its files are on the content origin, ending in `/`. It changes with them. */
  folder: string;
  files: ReadonlyMap<string, { body: Buffer; contentType: string }>;
  results: PlayerScript;
}

/**
 * The one place that knows the player: `h5p-standalone`, from this install and never from another
 * site. An install that left it out takes no H5P file.
 */
const PACKAGE = 'h5p-standalone';
export const H5P_FILES = {
  main: 'main.bundle.js',
  frame: 'frame.bundle.js',
  styles: 'styles/h5p.css',
} as const;

/** What has to be given along with the player: whose its parts are, and the texts of the licenses. */
export const H5P_NOTICES = 'licenses/h5p-player.txt';
const NOTICES = fileURLToPath(new URL('../../../licenses', import.meta.url));

/** The folder with what the package was built to, or undefined while it is not installed. */
function installedAt(): string | undefined {
  try {
    return dirname(createRequire(import.meta.url).resolve(PACKAGE));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'MODULE_NOT_FOUND') {
      return undefined;
    }
    throw err;
  }
}

async function filesIn(root: string): Promise<H5pPlayer['files']> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const names = entries
    .filter((entry) => entry.isFile() && !entry.name.endsWith('.map'))
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
  const read = async (name: string) => {
    const body = await readFile(join(root, name));
    return [name, { body, contentType: contentTypeOf(name) }] as const;
  };
  return new Map(await Promise.all(names.map(read)));
}

/** Reads the player once, at start. Undefined when this install has none. */
export async function loadH5pPlayer(root = installedAt()): Promise<H5pPlayer | undefined> {
  if (root === undefined) {
    return undefined;
  }
  const notices = [...(await filesIn(NOTICES))].map(
    ([name, file]) => [`licenses/${name}`, file] as const,
  );
  const files = new Map([...(await filesIn(root)), ...notices]);
  const missing = Object.values(H5P_FILES).find((name) => !files.has(name));
  if (missing !== undefined) {
    throw new Error(`the H5P player has no ${missing}`);
  }
  const version = versionOf(...[...files].flatMap(([name, { body }]) => [name, body]));
  return { folder: `/_lms/${version}/h5p/`, files, results: await loadH5pScript() };
}
