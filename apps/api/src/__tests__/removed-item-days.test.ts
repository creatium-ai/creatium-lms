import { REMOVED_ITEM_DAYS as toldToPeople } from '@open-lms/contracts';
import { REMOVED_ITEM_DAYS as kept } from '@open-lms/db';
import { expect, it } from 'vitest';

it('keeps a removed lesson for as many days as people are told', () => {
  expect(kept).toBe(toldToPeople);
});
