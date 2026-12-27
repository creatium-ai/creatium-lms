import { describe, expect, it } from 'vitest';
import { textOfPage } from '../page-words.js';
import { pieceOf, termsOf } from '../words.js';

const marked = (text: string, typed: string) => {
  const piece = pieceOf(text, termsOf(typed));
  return piece && piece.marks.map(([from, to]) => piece.text.slice(from, to));
};

describe('the words a person typed', () => {
  it('are small, without accents or signs, and each once', () => {
    expect(termsOf(`  Café, "CAFE" & (Zoë's) v2.0 | !x:* `)).toEqual([
      'cafe',
      'zoe',
      's',
      'v2',
      '0',
      'x',
    ]);
    expect(termsOf('... --- %%')).toEqual([]);
  });
});

describe('the piece of text around a match', () => {
  it('marks whole words, whatever their case and accents', () => {
    expect(marked('Zoë negotiates. Then zoe rests.', 'ZOE nego')).toEqual([
      'Zoë',
      'negotiates',
      'zoe',
    ]);
    expect(pieceOf('nothing here', ['else'])).toBeNull();
  });

  it('is short, cuts no word, and says where it was cut', () => {
    const text = `${'before '.repeat(40)}TARGET${' behind'.repeat(60)}`;
    const piece = pieceOf(text, ['target']);
    expect(piece?.text).toMatch(/^…before .*TARGET.* behind…$/);
    expect(piece?.text.length).toBeLessThanOrEqual(182);
    expect(marked(text, 'target')).toEqual(['TARGET']);
  });

  it('is short too when a text has no spaces', () => {
    const piece = pieceOf(`${'あ'.repeat(500)}`, ['あ']);
    expect(piece?.text.length).toBeLessThanOrEqual(182);
  });
});

describe('what a page says', () => {
  it('joins a word that is bold in part, and keeps lines apart', () => {
    const line = (...texts: string[]) => ({
      type: 'paragraph',
      content: texts.map((text) => ({ type: 'text', text })),
    });
    const doc = { type: 'doc', content: [line('nego', 'tiate'), line('next')] };
    expect(textOfPage(doc)).toBe('negotiate next ');
  });

  it.each([null, 'x', {}, { content: 'x' }, { content: [null, 7, { type: 3 }] }])(
    'is nothing for %j',
    (doc) => {
      expect(textOfPage(doc)).toBe('');
    },
  );
});
