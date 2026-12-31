// The upload of a package into the library, as the real API has it while LIBRARY_PACKAGES is on.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { UploadedLibraryPackage } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { keepPackage } from './library.ts';
import { libraryTakesPackages, MANIFEST, no, readPackage } from './package-uploads.ts';
import { permissionsNow, personaFailure, send, whoCalls } from './people.ts';

const UPLOAD = /^\/library-items\/packages\/(scorm|cmi5)$/;
const CREATED = 201;
const TITLE = 'Working at height, the basics';

export const isLibraryPackagesPath = (pathname: string): boolean => UPLOAD.test(pathname);

async function take(req: IncomingMessage, url: URL, token: string): Promise<Answer> {
  if (!libraryTakesPackages(token)) {
    return failure('not_found');
  }
  if (!permissionsNow(token).includes('courses.manage')) {
    return failure('forbidden');
  }
  const kind = UPLOAD.exec(url.pathname)?.[1] as keyof typeof MANIFEST;
  const { tail } = await readPackage(req);
  if (!tail.includes(MANIFEST[kind])) {
    return no('package_refused', ['no_manifest']);
  }
  const kept = keepPackage(token, url.searchParams.get('key') ?? '', kind, TITLE);
  const { id, title, createdAt, archivedAt } = kept;
  const body: UploadedLibraryPackage = { id, kind, title, createdAt, archivedAt };
  return { status: CREATED, body };
}

export async function answerLibraryPackages(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const caller = whoCalls(req);
  send(res, 'status' in caller ? personaFailure(caller) : await take(req, url, caller.token));
}
