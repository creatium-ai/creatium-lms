import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** The one script of the player page. */
export interface PlayerScript {
  /** Its address, which changes with the script, so a browser can keep it for ever. */
  path: string;
  source: string;
}

/** Where the standards library's build put it. */
const libraryRoot = (): string =>
  dirname(createRequire(import.meta.url).resolve('@open-lms/standards'));

/** The part of an address that changes with what is behind it. */
export const versionOf = (...parts: (string | Buffer)[]): string => {
  const hash = createHash('sha256');
  parts.forEach((part) => hash.update(part));
  return hash.digest('hex').slice(0, 16);
};

/** Reads a script of ours once, at start. */
export async function loadPlayerScript(
  root = libraryRoot(),
  built = 'scorm-player.js',
): Promise<PlayerScript> {
  const source = await readFile(join(root, built), 'utf8');
  return { path: `/_lms/${versionOf(source)}/player.js`, source };
}

/** The script that tells the LMS what H5P content reports. */
export const loadH5pScript = (root?: string): Promise<PlayerScript> =>
  loadPlayerScript(root, 'h5p-results.js');
