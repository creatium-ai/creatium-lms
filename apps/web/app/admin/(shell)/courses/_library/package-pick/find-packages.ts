'use server';

import { COMPANY_HEADERS, LibraryReadListQuery } from '@open-lms/contracts';
import { z } from 'zod';
import { fetchLibrary } from '../../../../../_api/library';
import { companyHeaders } from '../../../../../_lms/open-lms';
import { failureOf, type Failure } from '../../_actions/outcome';
import type { PackageChoice } from '../package-label';

type CompanyChanged = { kind: 'account'; state: 'company_changed' };
type Found = { kind: 'found'; items: PackageChoice[]; next: string | null };
export type FindPackagesResult = Found | CompanyChanged | Failure;

const Question = z.object({
  companyId: z.uuid(),
  kind: z.enum(['scorm', 'cmi5']),
  search: z
    .string()
    .trim()
    .transform((value) => value || undefined)
    .pipe(LibraryReadListQuery.shape.search),
  cursor: LibraryReadListQuery.shape.cursor.nullable(),
});

const companyChanged: CompanyChanged = { kind: 'account', state: 'company_changed' };

async function isCurrentCompany(companyId: string): Promise<boolean> {
  const company = await companyHeaders();
  const opened = company[COMPANY_HEADERS.open];
  return (
    company[COMPANY_HEADERS.page] === companyId && (opened === undefined || opened === companyId)
  );
}

/** The dedicated package reader uses the active management list. */
export async function findPackages(input: unknown): Promise<FindPackagesResult> {
  const question = Question.safeParse(input);
  if (!question.success) {
    return { kind: 'failed', requestId: null };
  }
  const { companyId, kind, search, cursor } = question.data;
  if (!(await isCurrentCompany(companyId))) {
    return companyChanged;
  }
  const query = new URLSearchParams({
    kind,
    ...(search ? { search } : {}),
    ...(cursor ? { cursor } : {}),
    limit: '20',
  });
  const answer = await fetchLibrary(query.toString());
  if (!answer.ok) {
    return answer.kind === 'account' && answer.state === 'company_changed'
      ? companyChanged
      : failureOf(answer);
  }
  const items = answer.data.items
    .filter((item) => item.archivedAt === null && item.content.kind === kind)
    .map(({ id, title, createdAt }) => ({ id, title, createdAt }));
  return { kind: 'found', items, next: answer.data.nextCursor };
}
