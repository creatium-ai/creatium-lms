// The public sign-in page of a company: one with a picture of its own, one without, and one whose
// people join with a work email.
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { failure } from './answers.ts';
import { send } from './people.ts';

const VERSION = '0b7f5a52-6d0e-4a0e-9a53-3c1f2a4b5c6d';
const PATH = /^\/companies\/(north-school|east-school|hill-school)(\/sign-in)?$/;
const NAMES: Readonly<Record<string, string>> = {
  'north-school': 'North School',
  'east-school': 'East School',
  'hill-school': 'Hill School',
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
  const body =
    picture === undefined
      ? {
          name: NAMES[slug],
          look: null,
          logo: null,
          signIn: own ? { version: VERSION } : null,
          ...(slug === 'hill-school' ? { joinByDomain: true } : {}),
        }
      : { version: VERSION, contentType: 'image/webp', data: PHOTO };
  send(res, { status: 200, body });
}
