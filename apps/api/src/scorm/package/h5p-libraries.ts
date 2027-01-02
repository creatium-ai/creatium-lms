import { z } from 'zod';
import { type PackageText } from './import.js';
import { refuse } from './problems.js';

// The name becomes a folder, so nothing in it can lead out of the package.
const LibraryName = z.string().regex(/^\w[\w.-]*$/u);
const Version = z.coerce.number().int().min(0);

/** The libraries that h5p.json, or a library, says it needs to play. */
export const Libraries = z.array(
  z.object({ machineName: LibraryName, majorVersion: Version, minorVersion: Version }),
);
type Needed = z.infer<typeof Libraries>;

export const folderOf = ({ machineName, majorVersion, minorVersion }: Needed[number]): string =>
  `${machineName}-${majorVersion}.${minorVersion}`;

const LibraryJson = z.object({ preloadedDependencies: Libraries.default([]) });
const MAX_BYTES = 1024 * 1024;
/** Far more than one piece of content has. Those after it are not looked into. */
const MAX_LIBRARIES = 300;

/** What a library needs in turn. Nothing when its description cannot be read. */
async function neededBy({ text }: PackageText, file: string): Promise<Needed> {
  try {
    return LibraryJson.parse(JSON.parse((await text(file, MAX_BYTES)) ?? '{}'))
      .preloadedDependencies;
  } catch {
    return [];
  }
}

/**
 * What plays the content comes in the file, and so does what that needs. Some tools leave a part
 * out, and then nothing would show.
 */
export async function checkLibraries(pack: PackageText, needed: Needed): Promise<void> {
  // A set goes through what is added to it on the way, each once.
  const folders = new Set(needed.map(folderOf));
  let looked = 0;
  for (const folder of folders) {
    const file = `${folder}/library.json`;
    if (!pack.names.has(file)) {
      refuse('h5p_library_missing', `The H5P file does not hold ${folder}, which it needs`, folder);
    }
    looked += 1;
    if (looked <= MAX_LIBRARIES) {
      (await neededBy(pack, file)).forEach((one) => folders.add(folderOf(one)));
    }
  }
}
