// The public sign-in page of a company: one with a picture of its own, and one without.
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { failure } from './answers.ts';
import { send } from './people.ts';

const VERSION = '0b7f5a52-6d0e-4a0e-9a53-3c1f2a4b5c6d';
const PATH = /^\/companies\/(north-school|east-school|lake-school)(\/sign-in)?$/;
const NAMES: Readonly<Record<string, string>> = {
  'north-school': 'North School',
  'east-school': 'East School',
  // People with a work email may join this one by themselves: see company-registration.ts.
  'lake-school': 'Lake School',
};
const PHOTO = readFileSync(
  new URL(
    '../../apps/web/app/admin/(shell)/courses/_cover/photos/two-people-plans.webp',
    import.meta.url,
  ),
).toString('base64');

export const isCompanyPath = (path: string): boolean => path.startsWith('/companies/');

export function answerCompany(_req: IncomingMessage, res: ServerResponse, url: URL): void {
  const [, slug = '', picture] = PATH.exec(url.pathname) ?? [];
  const own = slug === 'north-school';
  if (slug === '' || (picture !== undefined && !own)) {
    send(res, failure('not_found'));
    return;
  }
  const joining = slug === 'lake-school' ? { joining: true } : {};
  const signIn = own ? { version: VERSION } : null;
  const body =
    picture === undefined
      ? { name: NAMES[slug], look: null, logo: null, signIn, ...joining }
      : { version: VERSION, contentType: 'image/webp', data: PHOTO };
  send(res, { status: 200, body });
}
