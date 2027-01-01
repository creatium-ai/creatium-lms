const LINE_BREAKS = new Set([0x09, 0x0a, 0x0d]);

// A NUL cannot be stored, and other control characters have no place in a text.
function hasControl(value: string, allowLineBreaks: boolean): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    const control = code < 0x20 || code === 0x7f;
    if (control && !(allowLineBreaks && LINE_BREAKS.has(code))) {
      return true;
    }
  }
  return false;
}

export const oneLine = (value: string): boolean => !hasControl(value, false);
/** Tabs and line breaks may stay. */
export const manyLines = (value: string): boolean => !hasControl(value, true);
export const NO_CONTROL = 'Control characters are not allowed';
