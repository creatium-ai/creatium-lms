import { and, eq, lte, sql } from 'drizzle-orm';
import { type Operator } from '../operator.js';
import { listPendingImportCodeIds } from '../people/pending-import-codes.js';
import { organisations, pendingImportCodes } from '../schema.js';
import { type Database } from '../sign-in.js';

export const IMPORT_CODE_ACK = 'import-code-ack';

export type ImportCodeCommand =
  | { name: 'import-codes'; slug: string }
  | { name: typeof IMPORT_CODE_ACK; slug: string; personId: string };

const PERSON_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PAGE_SIZE = 100;
const overdueAt = sql`now() - interval '10 minutes'`;

export function parseImportCodes([name, slug, ...rest]: readonly string[]):
  ImportCodeCommand | undefined {
  if (!slug) {
    return undefined;
  }
  if (name === 'import-codes' && rest.length === 0) {
    return { name, slug };
  }
  if (name === IMPORT_CODE_ACK && rest.length === 1 && PERSON_ID.test(rest[0])) {
    return { name, slug, personId: rest[0] };
  }
  return undefined;
}

async function showPending(db: Database, companyId: string, cutoff: number, out: Operator['out']) {
  const pending = await listPendingImportCodeIds(db, companyId, new Date(cutoff), PAGE_SIZE + 1);
  if (pending.length === 0) {
    out('No overdue pending sign-in setup.');
  } else {
    pending.slice(0, PAGE_SIZE).forEach((id) => out(id));
    if (pending.length > PAGE_SIZE) {
      out(`Showing the first ${PAGE_SIZE} IDs. Reconcile them, then list again.`);
    }
  }
  return 0;
}

export async function runImportCodes(
  db: Database,
  command: ImportCodeCommand,
  { out }: Operator,
): Promise<number> {
  const [company] = await db
    .select({
      id: organisations.id,
      cutoff: sql<number>`extract(epoch from (${overdueAt})) * 1000`.mapWith(Number),
    })
    .from(organisations)
    .where(eq(organisations.slug, command.slug));
  if (!company) {
    out('No company has that address.');
    return 1;
  }
  if (command.name === 'import-codes') {
    return showPending(db, company.id, company.cutoff, out);
  }
  const [removed] = await db
    .delete(pendingImportCodes)
    .where(
      and(
        eq(pendingImportCodes.organisationId, company.id),
        eq(pendingImportCodes.personId, command.personId),
        lte(pendingImportCodes.createdAt, overdueAt),
      ),
    )
    .returning({ personId: pendingImportCodes.personId });
  out(
    removed
      ? 'Pending sign-in setup acknowledged.'
      : 'No overdue pending setup matched. Nothing was changed.',
  );
  return 0;
}
