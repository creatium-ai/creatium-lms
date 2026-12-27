import { describe, expect, it } from 'vitest';
import { mergedText } from '../content-copy';

describe('what is said when someone else changed the course too', () => {
  it('names the lessons both sides changed or moved, and the ones that are gone', () => {
    const text = mergedText({ shown: ['The tour'], gone: ['The quiz'] });
    expect(text).toContain('They also changed, moved or removed “The tour”, and yours is shown.');
    expect(text).toContain('They removed “The quiz”, which you had changed or moved.');
  });
});
