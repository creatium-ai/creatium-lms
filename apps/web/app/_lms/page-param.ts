import { COMPANY_HEADERS } from '@open-lms/contracts';
import type { NextRequest } from 'next/server';

const PARAM = 'lms';

/** A plain form sends no header, so its address says which LMS its page was made for. */
export const forLms = (address: string, id: string | null): string =>
  id === null ? address : `${address}?${PARAM}=${encodeURIComponent(id)}`;

/** Turns that address into the header the other calls of the page send. */
export function markPageLms(request: NextRequest): void {
  const id = request.nextUrl.searchParams.get(PARAM);
  if (id !== null && request.nextUrl.pathname.startsWith('/learner-api/')) {
    request.headers.set(COMPANY_HEADERS.page, id);
  }
}
