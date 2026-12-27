import { pageLms } from '../_lms/page-lms';
import {
  descriptors,
  FONT_SLOTS,
  FONT_SIZE_LIMIT,
  FONT_TYPES,
  type CompanyStyle,
} from './private-fonts';

export type Installed = Partial<Record<CompanyStyle, FontFace>>;

interface Read {
  company: string;
  signal: AbortSignal;
  family: string;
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
  const size = Number(response.headers.get('content-length'));
  if (
    !response.ok ||
    !size ||
    size > FONT_SIZE_LIMIT ||
    !FONT_TYPES.some((type) => type === response.headers.get('content-type'))
  ) {
    throw new Error('The font was unavailable.');
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== size || signal.aborted || pageLms() !== company) {
    throw new Error('The font was interrupted.');
  }
  const face = new FontFace(family, bytes, descriptors(style));
  await face.load();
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
