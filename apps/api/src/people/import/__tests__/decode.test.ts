import { describe, expect, it } from 'vitest';
import { wholeCharacters } from '@open-lms/contracts';
import { decodeFile } from '../decode.js';

const HALF = '\ud83d';
const NO_TEXT = 'This is not a text file. Save it as CSV UTF-8.';
const FILE = `email,name\nada@example.test,Ada ${HALF}`;

// So no row of a file has to be looked at for one.
describe('half a character in a CSV', () => {
  it.each([
    ['UTF-16', Buffer.from(`\ufeff${FILE}`, 'utf16le')],
    ['UTF-16 the other way round', Buffer.from(`\ufeff${FILE}`, 'utf16le').swap16()],
  ])('makes the file no text in %s', (_, bytes) => {
    const details = [{ path: 'file.encoding', message: NO_TEXT }];
    expect(() => decodeFile(bytes)).toThrow(expect.objectContaining({ details }));
  });

  it('is read as other letters where its bytes mean some', () => {
    const cut = Buffer.concat([Buffer.from('Ada '), Buffer.from([0xed, 0xa0, 0xbd])]);
    const { text, encoding } = decodeFile(cut);
    expect(encoding).toBe('windows-1252');
    expect(wholeCharacters(text)).toBe(true);
  });
});
