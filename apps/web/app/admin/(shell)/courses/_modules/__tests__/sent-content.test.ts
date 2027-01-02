import type { CollectionContent } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { sentContent } from '../sent-content';

const form: CollectionContent = {
  kind: 'collection',
  fields: [],
  seenBy: 'everyone',
  approval: false,
  entriesNeeded: 1,
};
const SET = '6e6e6e6e-0000-4000-8000-000000000050';
const chosen = { mode: 'apart', setId: SET } as const;
const gone = { mode: 'apart', setId: null } as const;

describe('how groups do a collection, as it is sent', () => {
  it.each([
    ['says nothing where nothing was ever chosen', undefined, undefined, {}],
    ['says what was chosen', undefined, chosen, { groups: chosen }],
    ['says that it is for everybody again', chosen, undefined, { groups: null }],
    ['leaves it as it is where the set is gone', gone, gone, {}],
  ])('%s', (_what, was, now, sent) => {
    const before = { ...form, ...(was && { groups: was }) };
    expect(sentContent({ ...form, ...(now && { groups: now }) }, before)).toEqual({
      ...form,
      ...sent,
    });
  });
});
