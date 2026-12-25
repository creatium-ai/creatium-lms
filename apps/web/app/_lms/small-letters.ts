import { CompanySlug } from '@open-lms/contracts';
import { NextResponse, type NextRequest } from 'next/server';

const isSlug = (name: string): boolean => CompanySlug.safeParse(name).success;

/**
 * Company addresses are in small letters. Someone who types /North-School goes to /north-school,
 * with the rest of the address as it was. Null for every other address.
 */
export function inSmallLetters(request: NextRequest): NextResponse | null {
  const [, name = '', ...rest] = request.nextUrl.pathname.split('/');
  const small = name.toLowerCase();
  const reads = request.method === 'GET' || request.method === 'HEAD';
  if (process.env.COMPANY_ADDRESSES !== 'true' || !reads || small === name || !isSlug(small)) {
    return null;
  }
  const address = request.nextUrl.clone();
  address.pathname = ['', small, ...rest].join('/');
  return NextResponse.redirect(address);
}
