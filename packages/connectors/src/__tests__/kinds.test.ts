import { describe, expect, it } from 'vitest';
import * as makers from '../providers.js';
import { type RecordKind } from '../types.js';

// What a coach may be given hangs on these, so a new provider has to be added here by hand.
const KINDS: Record<string, RecordKind[]> = {
  github: ['ticket'],
  google_calendar: ['meeting'],
  google_drive: ['doc'],
  hubspot: ['account', 'deal'],
  jira: ['ticket'],
  linear: ['ticket'],
  notion: ['doc'],
  onedrive: ['doc'],
  outlook_calendar: ['meeting'],
  salesforce: ['account', 'deal'],
};

describe('the kinds of record each provider has', () => {
  it('are named for every provider', () => {
    const named = Object.values(makers).map((make) => {
      const { id, kinds } = make();
      return [id, kinds];
    });
    expect(Object.fromEntries(named)).toEqual(KINDS);
  });
});
