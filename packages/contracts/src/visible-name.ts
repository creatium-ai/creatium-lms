// A Braille blank occupies a space without drawing dots. Joiners and variation selectors
// remain valid alongside visible characters, where they can be needed for spelling.
const ONLY_INVISIBLE = /^[\p{Default_Ignorable_Code_Point}\p{White_Space}\u2800]*$/u;

export const hasVisibleName = (name: string): boolean => !ONLY_INVISIBLE.test(name);
export const VISIBLE_NAME_REQUIRED = 'A name must contain a visible character';
