import { type PackageProblem, PackageRefused, refuse } from './problems.js';

// UTF-8 takes at most four bytes a character, so more bytes than this cannot pass the reader.
export const MAX_BYTES_PER_CHARACTER = 4;
// The XML declaration comes first and is plain ASCII in every encoding but UTF-16.
const DECLARATION_BYTES = 200;
const DECLARED = /^<\?xml[^>]*?\sencoding\s*=\s*["']([\w.:-]+)["']/u;

function decoded(bytes: Buffer, encoding: string): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    // Not text in that encoding, or an encoding this server does not know.
    return null;
  }
}

/** UTF-16 starts with a mark, or with "<" next to an empty byte. */
function utf16Of([first, second]: Buffer): string | null {
  if ((first === 0xff && second === 0xfe) || (first === 0x3c && second === 0)) {
    return 'utf-16le';
  }
  return (first === 0xfe && second === 0xff) || (first === 0 && second === 0x3c)
    ? 'utf-16be'
    : null;
}

/**
 * The manifest as text. UTF-8 is tried before what the XML declares: tools often declare another
 * encoding and write UTF-8, and text in another encoding is hardly ever valid UTF-8.
 */
export function manifestText(bytes: Buffer, name: string): string {
  const utf16 = utf16Of(bytes);
  const declared = DECLARED.exec(bytes.toString('latin1', 0, DECLARATION_BYTES))?.[1];
  const text = utf16
    ? decoded(bytes, utf16)
    : (decoded(bytes, 'utf-8') ?? (declared ? decoded(bytes, declared) : null));
  return (
    text ??
    refuse('manifest_invalid', `${name} is not text in UTF-8 or the encoding it declares`, name)
  );
}

/** The author reads this, and can change the manifest only where the course was made. */
export function manifestTooLarge(name: string, maxLength: number): never {
  const allowed = maxLength.toLocaleString('en-US');
  return refuse(
    'manifest_too_large',
    `${name} is longer than the ${allowed} characters allowed. Export the course again with fewer files, or split it into smaller courses.`,
    name,
  );
}

/** The file part of a package href: without parameters or fragment, percent-decoded. */
export function fileOfHref(href: string): string {
  const path = href.split(/[?#]/u, 1)[0];
  const decoded = path.split('/').map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });
  return decoded.join('/').normalize('NFC');
}

/** One thing a manifest's reader found wrong, whichever standard it reads. */
interface ReaderProblem {
  code: string;
  message: string;
  identifier?: string;
}

/** Refuses a package for what its manifest's reader reported. */
export function refuseManifest(
  errors: readonly ReaderProblem[],
  name: string,
  maxLength: number,
): never {
  if (errors.some((problem) => problem.code === 'too-large')) {
    manifestTooLarge(name, maxLength);
  }
  const list: PackageProblem[] = errors.map((problem) => ({
    code: 'manifest_invalid',
    path: problem.identifier ?? name,
    message: `${problem.code}: ${problem.message}`,
  }));
  throw new PackageRefused(list);
}
