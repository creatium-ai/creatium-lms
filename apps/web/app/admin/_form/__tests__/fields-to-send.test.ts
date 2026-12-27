import { describe, expect, it } from 'vitest';
import { fieldsToSend } from '../fields-to-send';

const OPENED = { name: 'Farid', isOn: true, ticks: ['a'] as string[] };

describe('the fields a form has to send', () => {
  it.each<[string, Partial<typeof OPENED>, Partial<typeof OPENED>[], string[]]>([
    ['none when nothing was changed', {}, [], []],
    ['what was changed', { name: 'Ada', ticks: [] }, [], ['name', 'ticks']],
    ['the same again after a save without an answer', { name: 'Ada' }, [{ name: 'Ada' }], ['name']],
    ['what was typed back after one', {}, [{ name: 'Ada' }], ['name']],
    [
      'what any of two such saves may have changed',
      {},
      [{ isOn: false }, { ticks: [] }],
      ['isOn', 'ticks'],
    ],
    ['none for one that had nothing of its own', { ticks: ['a'] }, [{}], []],
  ])('are %s', (_, mine, lost, fields) => {
    const all = lost.map((one) => ({ ...OPENED, ...one }));
    expect(fieldsToSend({ ...OPENED, ...mine }, OPENED, all)).toEqual(fields);
  });
});
