import { and, eq, lte, sql } from 'drizzle-orm';
import { type Operator } from '../operator.js';
import { listPendingImportCodeIds } from '../people/pending-import-codes.js';
import { organisations, pendingImportCodes } from '../schema.js';
import { type Database } from '../sign-in.js';

export const IMPORT_CODE_ACK = 'import-code-ack';

type CompanySelector = { slug: string } | { organisationId: string };
export type ImportCodeCommand = CompanySelector &
  ({ name: 'import-codes' } | { name: typeof IMPORT_CODE_ACK; personId: string });

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PAGE_SIZE = 100;
const overdueAt = sql`now() - interval '10 minutes'`;

export function parseImportCodes(
  [name, ...values]: readonly string[],
  organisationId?: string,
): ImportCodeCommand | undefined {
  const [slug, ...followingAddress] = values;
  if (organisationId === undefined ? !slug : !UUID.test(organisationId)) {
    return undefined;
  }
  const company = organisationId === undefined ? { slug } : { organisationId };
  const rest = organisationId === undefined ? followingAddress : values;
  if (name === 'import-codes' && rest.length === 0) {
    return { name, ...company };
  }
  if (name === IMPORT_CODE_ACK && rest.length === 1 && UUID.test(rest[0])) {
    return { name, ...company, personId: rest[0] };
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

function companiesFor(db: Database, selector: CompanySelector) {
  const match =
    'slug' in selector
      ? eq(organisations.slug, selector.slug)
      : eq(organisations.id, selector.organisationId);
  return db
    .select({
      id: organisations.id,
      cutoff: sql<number>`extract(epoch from (${overdueAt})) * 1000`.mapWith(Number),
    })
    .from(organisations)
    .where(match);
}

export async function runImportCodes(
  db: Database,
  command: ImportCodeCommand,
  { out }: Operator,
): Promise<number> {
  const [company] = await companiesFor(db, command);
  if (!company) {
    out(
      'slug' in command ? 'No company has that address.' : 'No company has that organization ID.',
    );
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
