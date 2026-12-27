import { z } from 'zod';
import { type Database } from '@open-lms/db';
import { CSV_TYPE, sendCsv } from '../http/csv.js';
import { type Api } from '../http/route.js';
import { roleExport } from '../people/role-export.js';

export function registerRoleExport(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/roles/export',
    access: 'roles.manage',
    query: z.strictObject({}),
    response: z.string(),
    sends: [CSV_TYPE],
    statuses: [200],
    send: (csv, _req, res) => Promise.resolve(sendCsv(res, 'role-assignments.csv', csv)),
    cacheControl: 'no-store',
    handler: async ({ principal, log }) => {
      const csv = await roleExport(db(), principal.organisationId);
      log({ level: 'info', msg: 'role assignments exported' });
      return csv;
    },
  });
}
