import { describe, expect, it } from 'vitest';
import {
  isReservedOwnFieldName,
  NewOwnFieldBody,
  OWN_FIELD_LIMITS,
  OwnFieldChangesBody,
  OwnFieldOrderBody,
  OwnFieldSeen,
} from '../own-fields.js';

const ID = '5f0c8a52-7c1e-4e0b-9f1d-3a2b4c5d6e7f';
const taken = (body: object) => NewOwnFieldBody.safeParse(body).success;
const text = (more: object = {}) => ({ name: 'Employee number', kind: 'text', ...more });
const list = (options?: unknown) => ({ name: 'Cost center', kind: 'choice', options });
const many = (count: number) => Array.from({ length: count }, (_, at) => `Choice ${at}`);

describe('a new field', () => {
  it('is about people, hidden from managers and not unique, unless it says otherwise', () => {
    expect(NewOwnFieldBody.parse(text({ name: '  Employee \n number ' }))).toEqual({
      about: 'person',
      name: 'Employee number',
      kind: 'text',
      isUnique: false,
      managersSee: false,
    });
  });

  it.each([
    ['no name', { name: ' ' }],
    ['a name nobody can see', { name: '\u200D' }],
    ['a name of joiners with a space between them', { name: '\u200D \u200D' }],
    ['a name of an empty braille cell', { name: '\u2800' }],
    ['a hidden character in its name', { name: 'Cost\u200Bcenter' }],
    ['a control character in its name', { name: 'Cost\u0000center' }],
    ['half a character in its name', { name: 'Cost \uD83D' }],
    ['a name that is too long', { name: 'x'.repeat(OWN_FIELD_LIMITS.name + 1) }],
    ['a kind that does not exist', { kind: 'link' }],
    ['a company', { organisationId: ID }],
    ['choices without being a list', { options: ['One'] }],
  ])('is refused with %s', (_what, wrong) => {
    expect(taken(text())).toBe(true);
    expect(taken(text(wrong))).toBe(false);
  });

  it('is unique only as text', () => {
    expect(taken(text({ isUnique: true }))).toBe(true);
    for (const kind of ['number', 'date']) {
      expect(taken({ name: 'Start', kind })).toBe(true);
      expect(taken({ name: 'Start', kind, isUnique: true })).toBe(false);
    }
    expect(taken({ ...list(['One']), isUnique: true })).toBe(false);
  });

  it('has choices when it is a list: at least one, up to the limit, no two alike', () => {
    expect(NewOwnFieldBody.parse(list([' Sales  EU ', 'IT']))).toMatchObject({
      options: ['Sales EU', 'IT'],
    });
    expect(taken(list(many(OWN_FIELD_LIMITS.options)))).toBe(true);
    const wrong = [undefined, [], many(OWN_FIELD_LIMITS.options + 1), ['IT', ' it '], ['']];
    expect(wrong.map((options) => taken(list(options)))).toEqual(wrong.map(() => false));
  });
});

describe('a change to a field', () => {
  const changed = (body: object) => OwnFieldChangesBody.safeParse({ revision: 0, ...body }).success;

  it('says what was seen, and what is new', () => {
    expect(changed({ name: 'Cost center' })).toBe(true);
    expect(changed({})).toBe(false);
    expect(OwnFieldChangesBody.safeParse({ name: 'Cost center' }).success).toBe(false);
  });

  it('never changes the kind, and turns unique only off', () => {
    expect(changed({ isUnique: false })).toBe(true);
    expect(changed({ isUnique: true })).toBe(false);
    expect(changed({ kind: 'text' })).toBe(false);
  });

  it('names each choice once: one that stays by its id, a new one by a key', () => {
    const KEY = ID.replace('5f0c', '6f0c');
    const stays = { id: ID, name: 'IT' };
    expect(changed({ options: [stays, { key: KEY, name: 'Sales' }] })).toBe(true);
    const wrong = [
      [stays, { id: ID.toUpperCase(), name: 'Sales' }],
      [
        { key: KEY, name: 'IT' },
        { key: KEY, name: 'Sales' },
      ],
      [stays, { key: KEY, name: 'it' }],
      [{ name: 'IT' }],
      [{ ...stays, key: KEY }],
      [{ key: KEY, name: '\u200D \u200D' }],
      [],
    ];
    expect(wrong.map((options) => changed({ options }))).toEqual(wrong.map(() => false));
  });
});

it('an order names every field once, and what was seen', () => {
  const order = { seenOrder: '0123456789abcdef', ids: [ID] };
  expect(OwnFieldOrderBody.parse(order)).toEqual({ about: 'person', ...order });
  for (const wrong of [{ ids: [ID, ID] }, { ids: [] }, { seenOrder: undefined }]) {
    expect(OwnFieldOrderBody.safeParse({ ...order, ...wrong }).success).toBe(false);
  }
});

it('a deletion says which version was seen', () => {
  expect(OwnFieldSeen.parse({ revision: '3' })).toEqual({ revision: 3 });
  for (const wrong of [{}, { revision: '-1' }, { revision: '' }]) {
    expect(OwnFieldSeen.safeParse(wrong).success).toBe(false);
  }
});

describe('a name the LMS uses itself', () => {
  it.each(['Name', 'E-mail', 'job_title', 'JOB  ROLE', 'Teams', 'Manager', 'Status'])(
    'is reserved: %s',
    (name) => expect(isReservedOwnFieldName('person', name)).toBe(true),
  );

  it.each(['Employee number', 'Cost center', 'Job level', 'Manager code'])('is free: %s', (name) =>
    expect(isReservedOwnFieldName('person', name)).toBe(false),
  );
});
