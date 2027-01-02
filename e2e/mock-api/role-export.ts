import type { IncomingMessage, ServerResponse } from 'node:http';
import { failure } from './answers.ts';
import { send } from './people.ts';
import { permissionsOf } from './people-rules.ts';
import { PEOPLE } from './personas.ts';
import { tokenOf } from './sessions.ts';

// A fixed two-grant sample for the browser journey. The API tests exercise the database rows.
const sample = [
  '"Name","Email","Status","Role","Scope","Unit","Unit ID","Source","Group path"',
  '"Priya Shah","priya.shah@example.org","active","Admin","Company-wide","","","Manual",""',
  '"Priya Shah","priya.shah@example.org","active","Creator","Company-wide","","","Manual",""',
];

export function answerRoleExport(req: IncomingMessage, res: ServerResponse): void {
  const key = tokenOf(req.headers.authorization).replace(/~.*$/, '');
  const caller = PEOPLE[key as keyof typeof PEOPLE] as
    (typeof PEOPLE)[keyof typeof PEOPLE] | undefined;
  if (!caller || !permissionsOf(caller.roles).includes('roles.manage')) {
    send(res, { ...failure('forbidden'), status: caller ? 403 : 401 });
    return;
  }
  res.writeHead(200, {
    'content-type': 'text/csv; charset=utf-8',
    'cache-control': 'no-store',
    'content-disposition': 'attachment; filename="role-assignments.csv"',
  });
  res.end('\ufeff' + sample.join('\r\n') + '\r\n');
}
