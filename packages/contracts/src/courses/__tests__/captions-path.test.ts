import { expect, it } from 'vitest';
import { captionsEndPath, captionsLineOf, captionsLinePath, isCaptionsEnd } from '../captions.js';

it('keeps the path of an end apart from that of its line, which an older page looks for', () => {
  expect(captionsEndPath(7)).toBe('body.line.7.end');
  expect(captionsLineOf(captionsEndPath(7))).toBeUndefined();
  expect(captionsLineOf(captionsLinePath(7))).toBe(7);
});

it.each([
  ['body.line.7.end', true],
  ['body.line.7', false],
  ['body.end', false],
  ['.end', false],
])('tells whether %j is the path of an end', (path, isEnd) => {
  expect(isCaptionsEnd(path)).toBe(isEnd);
});
