import type { PageDoc } from '@open-lms/contracts';
import { expect, it } from 'vitest';
import { placed } from '../packing';

const line = { type: 'paragraph' } as const;
const here = { type: 'package' } as const;
const doc = (...content: PageDoc['content']): PageDoc => ({ type: 'doc', content });

it('opens a page with a place for its package, and without one where there is none', () => {
  expect(placed(doc(line), true)).toEqual(doc(line, here));
  expect(placed(doc(here, line), true)).toEqual(doc(here, line));
  expect(placed(doc(here, line), false)).toEqual(doc(line));
});
