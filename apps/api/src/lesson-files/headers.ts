import { type HandInFileType } from '@open-lms/contracts';

/** The first one is added to a name that has none of them. */
const ENDINGS: Record<HandInFileType, readonly string[]> = {
  'application/pdf': ['.pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
};

/**
 * Nothing runs, nothing is loaded from elsewhere, and only this LMS can show it in a page.
 * Browsers show a PDF as an embedded object with a style of their own, which has to be let.
 */
const POLICY = [
  "default-src 'none'",
  "object-src 'self'",
  "style-src 'unsafe-inline'",
  "frame-ancestors 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** The name as uploaded, with the ending of what the file is: `report.exe` is kept as a PDF. */
function savedAs(fileName: string, contentType: HandInFileType): string {
  const endings = ENDINGS[contentType];
  const name = fileName.toLowerCase();
  return endings.some((ending) => name.endsWith(ending)) ? fileName : `${fileName}${endings[0]}`;
}

/**
 * RFC 6266: a plain name for old readers, and the real one with every other character escaped.
 * Half a character, which cannot be escaped, goes through bytes to become a replacement first.
 */
function named(name: string): string {
  const plain = name.replace(/[^\w .()-]/g, '_');
  const whole = encodeURIComponent(Buffer.from(name).toString()).replace(
    /['()*!]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `filename="${plain}"; filename*=UTF-8''${whole}`;
}

export interface SentFile {
  fileName: string;
  contentType: HandInFileType;
}

/** What a browser shows by itself, with nothing in it that runs. The others it can only save. */
const SHOWN: readonly HandInFileType[] = ['application/pdf', 'image/png', 'image/jpeg'];

export function lessonFileHeaders(
  { fileName, contentType }: SentFile,
  download: boolean,
): Record<string, string> {
  const shown = SHOWN.includes(contentType) && !download;
  return {
    'Cache-Control': 'private, no-store',
    'Content-Disposition': `${shown ? 'inline' : 'attachment'}; ${named(savedAs(fileName, contentType))}`,
    'Content-Security-Policy': POLICY,
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
  };
}
