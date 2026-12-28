import 'server-only';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { z } from 'zod';
import {
  FONT_SIZE_LIMIT,
  FONT_TYPES,
  LICENSE_HEADER,
  localCompanyFonts,
} from '../_brand/private-fonts';
import { isSameOrigin } from '../learner-api/learner-route';
import { askApi, callApi, type ApiCallContext } from './call';
import { refusedHere } from './forward-file';

const Version = z.strictObject({ version: z.uuid() });
const HEADERS = {
  'cache-control': 'private, no-store',
  'cross-origin-resource-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
};

const empty = (status: number) => new Response(null, { status, headers: HEADERS });
const valid = (request: Request, slot: string) =>
  /^[123]$/.test(slot) && z.uuid().safeParse(request.headers.get(COMPANY_HEADERS.page)).success;

function lengthOf(input: Request | Response) {
  const raw = input.headers.get('content-length') ?? '';
  return /^\d{1,10}$/.test(raw) ? Number(raw) : 0;
}

/** Bound both directions, including a shorter or longer body than advertised. */
async function bounded(input: Request | Response) {
  const length = lengthOf(input);
  const stream = input.body?.getReader();
  if (!stream || length < 1 || length > FONT_SIZE_LIMIT) {
    await stream?.cancel();
    return null;
  }
  const result = new Uint8Array(length);
  let offset = 0;
  for (;;) {
    const { value, done } = await stream.read();
    if (done) {
      return offset === length ? result.buffer : null;
    }
    if (offset + value.length > length) {
      await stream.cancel();
      return null;
    }
    result.set(value, offset);
    offset += value.length;
  }
}

export async function forwardFont(request: Request, slot: string, context?: ApiCallContext) {
  const invalid = refusedHere('validation_failed', 400);
  if (!localCompanyFonts()) {
    return { ok: false, failure: { code: 'not_found', status: 404, requestId: null } } as const;
  }
  if (
    !isSameOrigin(request) ||
    !valid(request, slot) ||
    request.headers.get(LICENSE_HEADER) !== 'true'
  ) {
    return invalid;
  }
  if (lengthOf(request) > FONT_SIZE_LIMIT) {
    return refusedHere('payload_too_large', 413);
  }
  const bytes = await bounded(request);
  if (!bytes) {
    return invalid;
  }
  return callApi(
    {
      method: 'PUT',
      path: '/admin/brand/fonts/' + slot,
      query: { licensed: 'true' },
      shape: Version,
      file: { bytes, type: 'application/octet-stream' },
    },
    context,
  );
}

export async function removeFontFile(request: Request, slot: string, context?: ApiCallContext) {
  if (!localCompanyFonts()) {
    return { ok: false, failure: { code: 'not_found', status: 404, requestId: null } } as const;
  }
  const version = z.uuid().safeParse(request.headers.get('x-brand-font-version'));
  if (!isSameOrigin(request) || !valid(request, slot) || !version.success) {
    return refusedHere('validation_failed', 400);
  }
  return callApi(
    {
      method: 'DELETE',
      path: '/admin/brand/fonts/' + slot,
      query: { version: version.data },
      shape: Version,
    },
    context,
  );
}

async function fontAnswer(answer: Response) {
  if (!answer.ok) {
    return empty([401, 403, 404].includes(answer.status) ? answer.status : 500);
  }
  const type = z.enum(FONT_TYPES).safeParse(answer.headers.get('content-type'));
  const version = z.uuid().safeParse(answer.headers.get('x-brand-font-version'));
  if (!type.success || !version.success) {
    return empty(500);
  }
  const bytes = await bounded(answer);
  if (!bytes) {
    return empty(500);
  }
  return new Response(bytes, {
    headers: {
      ...HEADERS,
      'content-type': type.data,
      'content-length': String(bytes.byteLength),
      'x-brand-font-size': String(bytes.byteLength),
      'x-brand-font-version': version.data,
    },
  });
}

/** The web session supplies the token and company headers. No external URL is accepted. */
export async function readFontFile(request: Request, slot: string, context?: ApiCallContext) {
  if (!localCompanyFonts()) {
    return empty(404);
  }
  if (!isSameOrigin(request) || !valid(request, slot)) {
    return empty(403);
  }
  try {
    const asked = await askApi({ method: 'GET', path: '/me/brand/fonts/' + slot }, context);
    return asked.ok ? await fontAnswer(asked.data) : empty(asked.failure.status || 500);
  } catch {
    return empty(500);
  }
}
