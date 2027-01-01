import { expect, it } from 'vitest';
import { inLoops } from '../work-loops.js';

const loops = (text: string) =>
  [...inLoops(new Map(text.split(' ').map((link) => link.split('>') as [string, string])))].sort();

it('finds no loop where everyone ends at somebody without a manager', () => {
  expect(loops('a>b b>c d>c')).toEqual([]);
});

it('finds everyone in a loop, and not who only reports into it', () => {
  expect(loops('x>a a>b b>c c>a')).toEqual(['a', 'b', 'c']);
  expect(loops('a>b b>a c>d d>c e>f')).toEqual(['a', 'b', 'c', 'd']);
  expect(loops('a>a b>a')).toEqual(['a']);
});
