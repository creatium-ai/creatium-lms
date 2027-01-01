/** A text without everything from `start` to `end`. Written out, as a pattern can take for ever. */
export function without(text: string, start: string, end: string): string {
  let kept = '';
  let at = 0;
  for (;;) {
    const from = text.indexOf(start, at);
    const to = from < 0 ? -1 : text.indexOf(end, from + start.length);
    if (to < 0) {
      return kept + text.slice(at);
    }
    kept += text.slice(at, from);
    at = to + end.length;
  }
}
