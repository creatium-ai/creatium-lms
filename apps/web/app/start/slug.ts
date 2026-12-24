import { CompanySlug, RESERVED_COMPANY_SLUGS } from '@open-lms/contracts';

/** The initial suggestion only. After an edit, the company decides what its address says. */
export function slugFromName(name: string): string {
  if (!name.trim()) {
    return '';
  }
  const base = name
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-/, '')
    .slice(0, CompanySlug.maxLength ?? undefined)
    .replace(/-$/, '');
  if (!base) {
    return 'company';
  }
  if (RESERVED_COMPANY_SLUGS.has(base)) {
    return `${base}-2`;
  }
  return CompanySlug.safeParse(base).success ? base : `${base}-team`;
}
