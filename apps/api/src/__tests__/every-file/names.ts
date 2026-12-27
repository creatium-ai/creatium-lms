/** What people call themselves, their teams, groups and courses, by what is special about it. */
const TYPED = {
  'a plain name': 'Maria Santos',
  commas: 'Santos, Maria, Dr.',
  quotes: 'The "blue" team',
  'a quote at each end': '"Blue"',
  'a leading =': '=1+1',
  'a formula with an address': '=HYPERLINK("https://example.test/?a=1","Open")',
  'a leading +': '+44 20 7946 0000',
  'a leading -': '-Night shift',
  'a leading @': '@home',
  'a leading = after spaces': '   =2+2',
  'a wide = that some keyboards type': '\uff1d1+1',
  'a formula after a semicolon': 'Sales;=1+1;',
  'a formula after a comma': 'Sales, =1+1',
  'an apostrophe in front': "'90s music",
  'a backslash at the end': 'North\\',
  'signs of a web page': '<b>R&amp;D</b> & more',
  'a separator that ends teams': 'North > South; East',
  'only digits': '007',
  emoji: '🎓 Welcome 👩🏽‍🚒🇮🇳',
  Hindi: 'सुरक्षा प्रशिक्षण',
  Arabic: 'السلامة من الحرائق (2026)',
  Persian: 'می\u200cخواهم',
  Chinese: '消防安全,第一课',
  'an accent of its own': 'Zoe\u0308 Sa\u0303o',
  '200 letters': 'Ab '.repeat(66) + 'Ab',
  '200 characters of Chinese': '安全'.repeat(100),
  '100 emoji': '🎓'.repeat(100),
  'spaces at the ends': '  Leeds  ',
} as const;

export type NameKind = keyof typeof TYPED;
export const NAMES = Object.entries(TYPED) as [NameKind, string][];

/** As the LMS keeps a name: without the spaces at its ends. */
export const kept = (typed: string): string => typed.trim();
/** A group, a team and a category are told apart by eye, so their letters are also kept in one form. */
export const keptInOneForm = (typed: string): string =>
  typed.normalize('NFC').replace(/\s+/gu, ' ').trim();
