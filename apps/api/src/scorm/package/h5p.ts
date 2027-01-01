import { z } from 'zod';
import { checkH5pFiles } from './h5p-files.js';
import { reports } from './h5p-reports.js';
import { type PackageText } from './import.js';
import { type PackageLimits } from './limits.js';
import { MAX_BYTES_PER_CHARACTER, manifestTooLarge } from './manifest-text.js';
import { type PackageLaunch } from './manifest.js';
import { refuse } from './problems.js';
import { shortTitle } from './title.js';

export const H5P_JSON = 'h5p.json';
const CONTENT = 'content/content.json';
const UNTITLED = 'Interactive content';

// The name becomes a folder, so nothing in it can lead out of the package.
const LibraryName = z.string().regex(/^\w[\w.-]*$/u);
const Version = z.coerce.number().int().min(0);

const H5pJson = z.object({
  title: z.string().default(''),
  mainLibrary: LibraryName,
  preloadedDependencies: z
    .array(z.object({ machineName: LibraryName, majorVersion: Version, minorVersion: Version }))
    .min(1),
});

/** Text of a JSON file as its value, or undefined when it is not JSON. */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function describedIn(text: string): z.infer<typeof H5pJson> {
  const described = H5pJson.safeParse(parsed(text));
  return described.success
    ? described.data
    : refuse('manifest_invalid', 'h5p.json does not name the library it plays with', H5P_JSON);
}

type Dependency = z.infer<typeof H5pJson>['preloadedDependencies'][number];
const folderOf = ({ machineName, majorVersion, minorVersion }: Dependency): string =>
  `${machineName}-${majorVersion}.${minorVersion}`;

/** What plays the content comes in the file. Some tools leave it out, and then nothing would show. */
function checkLibraries(names: ReadonlySet<string>, needed: readonly Dependency[]): void {
  const missing = needed.map(folderOf).find((folder) => !names.has(`${folder}/library.json`));
  if (missing !== undefined) {
    refuse('h5p_library_missing', 'The H5P file does not hold a library it needs', missing);
  }
}

/**
 * An .h5p file: one lesson. It is done when its content says so, or when it is opened if nothing in
 * it ever does.
 */
export async function readH5p(pack: PackageText, limits: PackageLimits): Promise<PackageLaunch> {
  const { names } = pack;
  const maxLength = limits.maxManifestLength;
  const text = await pack.text(H5P_JSON, maxLength * MAX_BYTES_PER_CHARACTER);
  const described = describedIn(text ?? manifestTooLarge(H5P_JSON, maxLength));
  checkH5pFiles(names);
  const { mainLibrary, preloadedDependencies: needed } = described;
  const main = needed.find(({ machineName }) => machineName === mainLibrary);
  if (!main) {
    return refuse('h5p_library_missing', 'h5p.json does not list its main library', mainLibrary);
  }
  checkLibraries(names, needed);
  if (!names.has(CONTENT)) {
    return refuse('launch_file_missing', 'The H5P file has no content in it', CONTENT);
  }
  const isHeard = await reports(pack, { name: mainLibrary, folder: folderOf(main) }, CONTENT);
  return {
    title: shortTitle(described.title.trim()) || UNTITLED,
    itemIdentifier: 'h5p',
    launchFile: H5P_JSON,
    launchHref: H5P_JSON,
    settings: { scormVersion: isHeard ? 'h5p' : 'h5p_silent' },
    warnings: [],
  };
}
