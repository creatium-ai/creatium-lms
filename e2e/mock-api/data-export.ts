// One person's data as a file: the same paths and refusals as the real API
// (apps/api/src/routes/data-export.ts). The ZIP has the names of the real files, and nothing in them.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { PERSON_DATA_FILES, zipOf } from '../helpers/zip-files.ts';
import { failure, type Answer } from './answers.ts';
import { peopleNow, send } from './people.ts';
import { permissionsOf } from './people-rules.ts';
import { PEOPLE } from './personas.ts';
import { tokenOf } from './sessions.ts';

const PATH = /^\/(?:me|people\/([^/]+))\/data-export$/;
const NONCE = /~.*$/;

export const isDataExportPath = (pathname: string): boolean => PATH.test(pathname);

function refusal(token: string, personId: string | undefined): Answer | null {
  const caller = PEOPLE[token.replace(NONCE, '') as keyof typeof PEOPLE] as
    (typeof PEOPLE)[keyof typeof PEOPLE] | undefined;
  if (caller === undefined) {
    return { ...failure('forbidden'), status: 401 };
  }
  if (personId === undefined) {
    return null;
  }
  if (!permissionsOf(caller.roles).includes('people.manage')) {
    return failure('forbidden');
  }
  return peopleNow(token).some(({ id }) => id === personId) ? null : failure('not_found');
}

export function answerDataExport(req: IncomingMessage, res: ServerResponse, url: URL): void {
  const refused = refusal(tokenOf(req.headers.authorization), PATH.exec(url.pathname)?.[1]);
  if (refused) {
    send(res, refused);
    return;
  }
  res.writeHead(200, {
    'content-type': 'application/zip',
    'content-disposition': 'attachment; filename="personal-data-2026-12-26.zip"',
  });
  res.end(zipOf(PERSON_DATA_FILES, 0));
}
