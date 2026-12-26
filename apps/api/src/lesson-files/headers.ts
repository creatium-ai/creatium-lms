import { type LessonFileType } from '@open-lms/contracts';

const ENDINGS: Record<LessonFileType, string> = {
  'application/pdf': '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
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
function savedAs(fileName: string, contentType: LessonFileType): string {
  const ending = ENDINGS[contentType];
  return fileName.toLowerCase().endsWith(ending) ? fileName : `${fileName}${ending}`;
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
  contentType: LessonFileType;
}

/** A browser shows a PDF by itself. The other two it can only save. */
export function lessonFileHeaders(
  { fileName, contentType }: SentFile,
  download: boolean,
): Record<string, string> {
  const shown = contentType === 'application/pdf' && !download;
  return {
    'Cache-Control': 'private, no-store',
    'Content-Disposition': `${shown ? 'inline' : 'attachment'}; ${named(savedAs(fileName, contentType))}`,
    'Content-Security-Policy': POLICY,
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
  };
}
