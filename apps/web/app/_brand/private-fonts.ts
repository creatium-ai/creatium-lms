export const FONT_SLOTS = { Regular: 1, Bold: 2, Italic: 3 } as const;
export type CompanyStyle = keyof typeof FONT_SLOTS;
export const FONT_SIZE_LIMIT = 2 * 1024 * 1024;
export const FONT_TYPES = ['font/woff2', 'font/woff', 'font/ttf', 'font/otf'] as const;
export const LICENSE_HEADER = 'x-confirm-font-license';

export function localCompanyFonts() {
  const local = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
  return local && process.env.LMS_COMPANY_FONT_LOCAL === 'true';
}

export function descriptors(style: CompanyStyle): FontFaceDescriptors {
  return {
    weight: style === 'Bold' ? '700' : '400',
    style: style === 'Italic' ? 'italic' : 'normal',
  };
}
