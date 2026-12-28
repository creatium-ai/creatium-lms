import { makerTokens } from '@open-lms/maker-ui/theme';
import { pageLms } from '../_lms/page-lms';
import { FONT_SLOTS, FONT_SIZE_LIMIT, FONT_TYPES, type CompanyStyle } from './private-fonts';

export type Installed = Partial<Record<CompanyStyle, FontFace>>;
const versions = new WeakMap<FontFace, string>();
export const versionOf = (face?: FontFace) => face && versions.get(face);

export function descriptors(style: CompanyStyle): FontFaceDescriptors {
  const weight = makerTokens.fontWeight;
  return {
    weight: String(style === 'Bold' ? weight.semibold : weight.regular),
    style: style === 'Italic' ? 'italic' : 'normal',
  };
}

interface Read {
  company: string;
  signal: AbortSignal;
  family: string;
}

function verifiedSize(response: Response) {
  // A proxy can omit Content-Length or report the size of the compressed transfer.
  const size = Number(
    response.headers.get('x-brand-font-size') ?? response.headers.get('content-length'),
  );
  const mime = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (
    !response.ok ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > FONT_SIZE_LIMIT ||
    !FONT_TYPES.some((type) => type === mime)
  ) {
    throw new Error('The font was unavailable.');
  }
  return size;
}

async function fetchFont({ company, signal, family }: Read, style: CompanyStyle) {
  if (pageLms() !== company) {
    throw new Error('The open company changed.');
  }
  const response = await fetch('/learner-api/me/fonts/' + FONT_SLOTS[style], {
    signal,
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
  });
  if (response.status === 404) {
    return undefined;
  }
  const size = verifiedSize(response);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== size || signal.aborted || pageLms() !== company) {
    throw new Error('The font was interrupted.');
  }
  const face = new FontFace(family, bytes, descriptors(style));
  await face.load();
  const version = response.headers.get('x-brand-font-version');
  if (version) {
    versions.set(face, version);
  }
  return face;
}

/** Inter is drawn until the new family has loaded. A missing optional style can be synthesized. */
export async function loadFamily(company: string, signal: AbortSignal) {
  const read = { company, signal, family: 'Company-' + crypto.randomUUID() };
  const Regular = await fetchFont(read, 'Regular');
  if (!Regular) {
    return { fonts: {}, failed: false };
  }
  const optional = await Promise.allSettled([fetchFont(read, 'Bold'), fetchFont(read, 'Italic')]);
  const [bold, italic] = optional;
  const fonts: Installed = {
    Regular,
    Bold: bold.status === 'fulfilled' ? bold.value : undefined,
    Italic: italic.status === 'fulfilled' ? italic.value : undefined,
  };
  return { fonts, failed: optional.some((file) => file.status === 'rejected') };
}
