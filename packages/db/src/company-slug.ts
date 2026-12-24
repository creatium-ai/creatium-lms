import { eq, inArray } from 'drizzle-orm';
import { organisations } from './schema.js';
import { type Database } from './sign-in.js';

/** The same maximum as organisations_slug_format. Keep a complete suffix even after truncation. */
const SLUG_LENGTH = 40;
const LOOKUP_BATCH = 32;

function numbered(base: string, number: number): string {
  if (number === 1) {
    return base;
  }
  const suffix = `-${number}`;
  return base.slice(0, SLUG_LENGTH - suffix.length).replace(/-$/, '') + suffix;
}

// If the first suggestion has since been taken, continue its sequence. Keep a number that
// belongs to the company's own name when there is no such sequence.
async function sequence(db: Database, slug: string) {
  const match = /^(.+)-([1-9][0-9]*)$/.exec(slug);
  if (match && Number.isSafeInteger(Number(match[2]) + LOOKUP_BATCH)) {
    const [stem] = await db
      .select({ id: organisations.id })
      .from(organisations)
      .where(eq(organisations.slug, match[1]));
    if (stem && Number(match[2]) > 1) {
      return { base: match[1], first: Number(match[2]) };
    }
  }
  return { base: slug, first: 1 };
}

/** The caller checks the base against the reserved names. None ends in a numeric suffix. */
export async function nextCompanySlug(db: Database, slug: string): Promise<string> {
  const { base, first } = await sequence(db, slug);
  for (let start = first; ; start += LOOKUP_BATCH) {
    const choices = Array.from({ length: LOOKUP_BATCH }, (_, i) => numbered(base, start + i));
    const taken = await db
      .select({ slug: organisations.slug })
      .from(organisations)
      .where(inArray(organisations.slug, choices));
    const used = new Set(taken.map(({ slug }) => slug));
    const free = choices.find((slug) => !used.has(slug));
    if (free) {
      return free;
    }
  }
}
