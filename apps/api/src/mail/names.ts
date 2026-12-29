import { withoutTurnedText } from '@open-lms/contracts';
import { oneLine } from './escape.js';

// Even plain-text readers turn a web address into a link. Names that people type are words here.

const YOUR_COMPANY = 'your company';
const LEFT_OUT = '…';

const WEB_ADDRESS = /:[\\/]{2}|(?<![\p{L}\p{N}])www\.\S/iu;
// Real names have the same form, as "Node.js/React", so a space ends the link and all words stay.
const DOMAIN_WITH_PATH = /([.。]\p{L}[\p{L}\p{M}\p{N}-]+(?::\d+)?)([/?#])(?=\S)/gu;
const HAS_WORDS = /[\p{L}\p{N}]/u;

function plainWord(word: string): string {
  // Full-width letters and signs lead to the same address.
  const read = word.normalize('NFKC');
  if (WEB_ADDRESS.test(read)) {
    return LEFT_OUT;
  }
  const spaced = read.replace(DOMAIN_WITH_PATH, '$1 $2 ');
  return spaced === read ? word : spaced;
}

/** A name somebody typed, as one line of plain words. Empty when it was nothing but an address. */
export function plainName(typed: string): string {
  const line = oneLine(withoutTurnedText(typed));
  const plain = line.replace(/\S+/gu, plainWord);
  return plain === line || HAS_WORDS.test(plain) ? plain : '';
}

// In account mail, even a bare domain or email address could turn into a link.
const looksLikeLink = (name: string): boolean =>
  /[@。]|[.:]\S|[\\/]{2}/u.test(name.normalize('NFKC'));

/** The company, with the words that go around it in "to join the Acme learning platform". */
export function companyWords(
  typed: string,
  { noLinks = false } = {},
): { the: string; name: string; platform: string } {
  const name = plainName(typed);
  if (name === '' || (noLinks && looksLikeLink(name))) {
    return { the: '', name: YOUR_COMPANY, platform: "'s learning platform" };
  }
  return {
    // Some have the word in their name, and some already call themselves a learning platform.
    the: /^the\b/i.test(name) ? '' : 'the ',
    name,
    platform: /\blearning platform$/i.test(name) ? '' : ' learning platform',
  };
}

export const withPlainTitles = <T extends { title: string }>(courses: readonly T[]): T[] =>
  courses.map((course) => ({ ...course, title: plainName(course.title) || 'a course' }));

/** Stricter, for who has not shown yet that the address is theirs: no domain and no email either. */
export function companyInSignUp(typed: string): string {
  const name = oneLine(typed);
  return looksLikeLink(name) ? YOUR_COMPANY : name;
}
