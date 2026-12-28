import { describe, expect, it } from 'vitest';
import { mergedText } from '../content-copy';
import { NO_CLASHES } from '../merge';

describe('what is said when someone else changed the course too', () => {
  it('names the lessons both sides changed or moved, and the ones that are gone', () => {
    const text = mergedText({ ...NO_CLASHES, shown: ['The tour'], gone: ['The quiz'] });
    expect(text).toContain('They also changed, moved or removed “The tour”, and yours is shown.');
    expect(text).toContain('They removed “The quiz”, which you had changed or moved.');
  });

  it('names the lessons that could not go where they were put', () => {
    const text = mergedText({ ...NO_CLASHES, unmoved: ['The tour', 'The quiz'] });
    expect(text).toContain(
      'You moved “The tour”, “The quiz” to a module that is full or was removed, so that move was not kept.',
    );
    expect(text).not.toContain('yours is shown');
  });
});
