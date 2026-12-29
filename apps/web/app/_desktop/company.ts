import 'server-only';
import { attemptCap, CompanySlug, MOST_STRANGERS } from '@open-lms/contracts';
import { downloadName, setupAddress } from '@open-lms/contracts/desktop';
import { companyAddresses } from '../_api/company';
import type { Me } from '../_api/me';
import { readMyLms } from '../_api/my-lms';
import { ownHost, usesHttps } from '../_auth/settings';

const attempts = attemptCap({ most: 3, windowMs: 10 * 60_000, keys: MOST_STRANGERS });
const cache = { 'Cache-Control': 'private, no-store' };

export function unavailable(status: number) {
  return new Response(null, { status, headers: cache });
}

// Plain download links cannot send the header that binds fetch calls to this tab.
export function checkDownload(query: URLSearchParams, me: Me) {
  if (query.get('company') !== me.organisationId) {
    return unavailable(403);
  }
  return attempts.take(me.id) ? null : unavailable(429);
}

export async function desktopHome(id: string) {
  const host = ownHost();
  if (!host) {
    return null;
  }
  const origin = (usesHttps() ? 'https://' : 'http://') + host;
  if (!companyAddresses()) {
    return setupAddress(origin);
  }
  const mine = await readMyLms();
  const current = mine.ok && mine.data.items.find((item) => item.open && item.id === id);
  const slug = CompanySlug.safeParse(current && current.slug);
  return slug.success ? setupAddress(origin + '/' + slug.data) : null;
}

export function attachment(
  name: string | null,
  home: string | null,
  file: { name: string; bytes: number },
) {
  const extension = file.name.endsWith('.exe') ? 'exe' : 'dmg';
  const custom = home && downloadName(name ?? 'LMS', home, extension);
  return {
    ...cache,
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': 'attachment; filename="' + (custom ?? file.name) + '"',
    'Content-Length': String(file.bytes),
    'X-Content-Type-Options': 'nosniff',
  };
}
