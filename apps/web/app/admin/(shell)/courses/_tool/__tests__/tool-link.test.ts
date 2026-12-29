import { expect, it } from 'vitest';
import { linkFor } from '../tool-link';

const A = { toolId: 'a', url: 'https://a.example.org/call' };
const B = { toolId: 'b', url: 'https://b.example.org/quiz' };

it.each([
  ['another tool starts at its own page', 'b', A, A, ''],
  ['the saved tool gets its link back', 'a', B, A, A.url],
  ['a tool that is not saved has no link to get back', 'a', B, undefined, ''],
  ['a link typed first is for the first tool', 'a', { ...B, toolId: null }, undefined, B.url],
])('%s', (_, toolId, chosen, saved, url) => {
  expect(linkFor(toolId, chosen, saved)).toBe(url);
});
