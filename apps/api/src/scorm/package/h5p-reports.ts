import { z } from 'zod';
import { type PackageText } from './import.js';

/** Longer scripts than any library has are not read. What is left unread counts as silent. */
const MAX_SCRIPT_BYTES = 4 * 1024 * 1024;
const MAX_CONTENT_BYTES = 8 * 1024 * 1024;
/** Scripts that are read of one file, over all its libraries. A whole course needs far fewer. */
const MAX_SCRIPTS = 300;

/** How a library says with xAPI that somebody is done: by H5P's own functions, or by the verb. */
const SAYS_DONE =
  /triggerXAPI(?:Completed|Scored)|(?:triggerXAPI|createXAPIEventTemplate|setVerb)\(\s*["'`](?:completed|answered)["'`]/u;

/** These pass on how the parts inside them went: without one that reports, they say nothing. */
const HOLDERS: ReadonlySet<string> = new Set([
  'H5P.Column',
  'H5P.CoursePresentation',
  'H5P.InteractiveBook',
  'H5P.InteractiveVideo',
]);

/** Parts of content.json name their library as "H5P.MultiChoice 1.16". */
const PART = /"library"\s*:\s*"(\w[\w.-]*) (\d+\.\d+)"/gu;

interface Library {
  name: string;
  folder: string;
}

const Scripts = z.object({ preloadedJs: z.array(z.object({ path: z.string() })).default([]) });

async function scriptsOf({ text }: PackageText, folder: string): Promise<string[]> {
  try {
    const described = await text(`${folder}/library.json`, MAX_SCRIPT_BYTES);
    return Scripts.parse(JSON.parse(described ?? '{}')).preloadedJs.map(({ path }) => path);
  } catch {
    // It can still play, or show why not. What it reports cannot be known.
    return [];
  }
}

/** Looks through libraries, and through no more scripts than allowed. */
function searcher(pack: PackageText) {
  let left = MAX_SCRIPTS;
  return async (folder: string): Promise<boolean> => {
    const scripts = (await scriptsOf(pack, folder)).slice(0, left);
    left -= scripts.length;
    for (const path of scripts) {
      const script = await pack.text(`${folder}/${path}`, MAX_SCRIPT_BYTES).catch(() => undefined);
      if (script !== undefined && SAYS_DONE.test(script)) {
        return true;
      }
    }
    return false;
  };
}

/** The libraries of the parts of the content, each once. */
function partsIn(content: string): Library[] {
  const parts = new Map<string, Library>();
  for (const [, name, version] of content.matchAll(PART)) {
    parts.set(`${name}-${version}`, { name, folder: `${name}-${version}` });
  }
  return [...parts.values()].slice(0, MAX_SCRIPTS);
}

/** Whether the content ever says that somebody is done with it, as far as its scripts tell. */
export async function reports(
  pack: PackageText,
  main: Library,
  contentFile: string,
): Promise<boolean> {
  const saysDone = searcher(pack);
  if (!(await saysDone(main.folder))) {
    return false;
  }
  if (!HOLDERS.has(main.name)) {
    return true;
  }
  const content = await pack.text(contentFile, MAX_CONTENT_BYTES);
  for (const { name, folder } of partsIn(content ?? '')) {
    if (!HOLDERS.has(name) && (await saysDone(folder))) {
      return true;
    }
  }
  return false;
}
