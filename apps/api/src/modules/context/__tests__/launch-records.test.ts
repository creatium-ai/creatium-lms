import { type LatestRecord } from '@open-lms/db';
import { describe, expect, it } from 'vitest';
import { fitted, MOST_OF_A_KIND, recordsFor, TITLE_LENGTH } from '../launch-records.js';
import { type RecordField } from '../packet-rules.js';

const FIELDS: RecordField[] = ['accounts', 'deals', 'docs', 'tickets'];
const list = (many: number, title: (at: number) => string): LatestRecord[] =>
  Array.from({ length: many }, (_, at) => ({ id: `r${at}`, title: title(at), url: null }));
const everyField = (title: (at: number) => string, many = MOST_OF_A_KIND) =>
  new Map(FIELDS.map((field) => [field, list(many, title)]));

describe('the records that fit in a packet', () => {
  it('are the first five of each kind, in order', () => {
    const { deals = [], tickets = [] } = fitted(everyField((at) => `Record ${at}`, 9));
    expect(deals.map(({ id }) => id)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4']);
    expect(tickets).toHaveLength(5);
  });

  it('keep the link when there is one', () => {
    const url = 'https://crm.example.test/deals/1';
    const records = [
      { id: '1', title: 'One', url },
      { id: '2', title: 'Two', url: null },
    ];
    expect(fitted(new Map([['deals', records]]))).toEqual({
      deals: [
        { id: '1', title: 'One', url },
        { id: '2', title: 'Two' },
      ],
    });
  });

  it('go without a link that a coach would refuse the packet for', () => {
    const link = (length: number) => 'https://crm.example.test/'.padEnd(length, 'a');
    const records = [2048, 2049].map((length) => ({
      id: `${length}`,
      title: 'One',
      url: link(length),
    }));
    expect(fitted(new Map([['deals', records]]))).toEqual({
      deals: [
        { id: '2048', title: 'One', url: link(2048) },
        { id: '2049', title: 'One' },
      ],
    });
  });

  it('have long titles cut, by whole letters', () => {
    const { docs = [] } = fitted(new Map([['docs', list(1, () => '😀'.repeat(300))]]));
    expect(Array.from(docs[0].title)).toHaveLength(TITLE_LENGTH);
    expect(docs[0].title).toMatch(/^(😀)+…$/u);
  });

  // A coach refuses the whole packet, skills and all, when its context is over 4,096 bytes.
  it.each([
    { script: 'Latin', letter: 'a' },
    { script: 'Hindi', letter: 'क' },
    { script: 'emoji', letter: '😀' },
    { script: 'quotes', letter: '"' },
  ])('leave room for the rest when every title is long, in $script', ({ letter }) => {
    const chosen = fitted(everyField(() => letter.repeat(300)));
    const seen = Object.fromEntries(
      Object.entries(chosen).map(([field, records]) => [
        field,
        records.map(({ title }) => ({ title })),
      ]),
    );
    expect(Buffer.byteLength(JSON.stringify(seen))).toBeLessThan(2500);
    for (const field of FIELDS) {
      expect(chosen[field]?.length).toBeGreaterThan(0);
    }
  });

  it('are read for the fields asked for only', async () => {
    const asked: RecordField[] = [];
    const records = await recordsFor(['deals'], async (field) => {
      asked.push(field);
      return list(1, () => 'One');
    });
    expect(asked).toEqual(['deals']);
    expect(records).toEqual({ deals: [{ id: 'r0', title: 'One' }] });
  });
});
