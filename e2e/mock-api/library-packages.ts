// Packages of the library, as the real API has them while LIBRARY_PACKAGES is on: the upload of one,
// and putting one in a module.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AttachLibraryPackageBody, UploadedLibraryPackage } from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import { placeRefusal, putPackage, readModules } from './admin-modules.ts';
import { failure, type Answer } from './answers.ts';
import { keepPackage, keptPackage } from './library.ts';
import { libraryTakesPackages, MANIFEST, no, readPackage } from './package-uploads.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

const UPLOAD = /^\/library-items\/packages\/(scorm|cmi5)$/;
const ATTACH = /^\/courses\/([^/]+)\/modules\/([^/]+)\/library-package$/;
const CREATED = 201;
const TITLE = 'Working at height, the basics';

export const isLibraryPackagesPath = (pathname: string): boolean =>
  UPLOAD.test(pathname) || ATTACH.test(pathname);

async function upload(req: IncomingMessage, url: URL, token: string): Promise<Answer> {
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

/** The package goes in as one lesson, in the course as its page showed it. */
async function attach(req: IncomingMessage, url: URL, token: string): Promise<Answer> {
  const [, courseId = '', moduleId = ''] = ATTACH.exec(url.pathname) ?? [];
  const asked = (await readJson(req)) as AttachLibraryPackageBody;
  const course = courseNow(token, courseId);
  const kept = keptPackage(token, asked.libraryItemId);
  const place = { kind: 'modules', id: moduleId } as const;
  if (!course || !kept || placeRefusal(token, course, place, kept.content.kind)) {
    return failure('not_found');
  }
  if (readModules(token, course, false).revision !== asked.revision) {
    return failure('modules_changed');
  }
  const { title, content } = kept;
  return { status: CREATED, body: putPackage(token, course, place, { title, content }).course };
}

async function answer(req: IncomingMessage, url: URL, token: string): Promise<Answer> {
  if (!libraryTakesPackages(token)) {
    return failure('not_found');
  }
  if (!permissionsNow(token).includes('courses.manage')) {
    return failure('forbidden');
  }
  return UPLOAD.test(url.pathname) ? upload(req, url, token) : attach(req, url, token);
}

export async function answerLibraryPackages(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const caller = whoCalls(req);
  send(res, 'status' in caller ? personaFailure(caller) : await answer(req, url, caller.token));
}
