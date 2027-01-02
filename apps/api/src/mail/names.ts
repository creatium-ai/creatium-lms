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

// No address ends in a dot and one letter, so "S.p.A." and "J.P. Morgan" stay names.
const ADDRESS = /@|:\S|[\\/]{2}|[.。](?:\p{L}{2}|\p{N})/u;
const UNSEEN = /[\p{M}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

// In account mail, even a bare domain or email address could turn into a link.
function looksLikeLink(name: string): boolean {
  // What nobody sees, or sits on a letter, must not hide the letters after a dot.
  const read = name.normalize('NFKC').replace(UNSEEN, '');
  return WEB_ADDRESS.test(read) || ADDRESS.test(read);
}

/** The company, with the words that go around it in "to join the Acme learning platform". */
export function companyWords(
  typed: string,
  { noLinks = false } = {},
): { the: string; name: string; platform: string } {
  const name = plainName(typed);
  if (name === '' || (noLinks && looksLikeLink(oneLine(typed)))) {
    return { the: '', name: YOUR_COMPANY, platform: "'s learning platform" };
  }
  return {
    // Some have the word in their name, and some already call themselves a learning platform.
    the: /^the\b/i.test(name) ? '' : 'the ',
    name,
    platform: /\blearning platform$/i.test(name) ? '' : ' learning platform',
  };
}

/** A person in an email to somebody else. A directory can put an address in the display name too. */
export function learnerName(value: string | null): string {
  const name = plainName(value ?? '');
  return name && !name.normalize('NFKC').includes('@') ? name : 'Learner';
}

export const withPlainTitles = <T extends { title: string }>(courses: readonly T[]): T[] =>
  courses.map((course) => ({ ...course, title: plainName(course.title) || 'a course' }));

/** Stricter, for who has not shown yet that the address is theirs: no domain and no email either. */
export function companyInSignUp(typed: string): string {
  const name = oneLine(typed);
  return looksLikeLink(name) ? YOUR_COMPANY : name;
}
