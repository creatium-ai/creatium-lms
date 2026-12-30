// White space, control characters, half a character, and all that has no picture of its own: joiners,
// direction marks, variation selectors, tags and fillers. The empty braille cell is one to Unicode.
const UNSEEN = /[\s\p{Cc}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/gu;

/**
 * Whether anything of a name can be seen. The characters that cannot are fine beside others: names
 * in many languages, and joined emoji, are written with them.
 */
export const canBeSeen = (name: string): boolean => name.replace(UNSEEN, '') !== '';
export const NOT_SEEN = 'Use at least one character that can be seen';
