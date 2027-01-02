import { COMPANY_HEADERS } from '@open-lms/contracts';
import type { NextRequest } from 'next/server';

export const LMS_PARAM = 'lms';
/** What a page asks for with a form or an address of its own, and not with `fetch`. */
const ASKED_PLAINLY = [
  '/learner-api/',
  '/admin/analytics/export',
  '/admin-api/lesson-pictures/',
  '/admin-api/lesson-files/',
  '/admin-api/people/',
  '/admin-api/courses/',
];

/** A plain form sends no header, so its address says which LMS its page was made for. */
export function forLms(address: string, id: string | null): string {
  const separator = address.includes('?') ? '&' : '?';
  return id === null ? address : `${address}${separator}${LMS_PARAM}=${encodeURIComponent(id)}`;
}

/** Turns that address into the header the other calls of the page send. */
export function markPageLms(request: NextRequest): void {
  const id = request.nextUrl.searchParams.get(LMS_PARAM);
  const { pathname } = request.nextUrl;
  if (id !== null && ASKED_PLAINLY.some((start) => pathname.startsWith(start))) {
    request.headers.set(COMPANY_HEADERS.page, id);
  }
}
