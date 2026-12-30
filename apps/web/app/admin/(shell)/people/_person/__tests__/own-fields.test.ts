// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HOURS, LISBON, NUMBER, OFFICE, START } from '../../../../../../test/own-fields';
import { aPerson, PERSON_ID } from '../../../../../../test/people';
import { fetchOwnFields } from '../../../../../_api/own-fields';
import { loadPerson } from '../../../../../_api/people';
import { loadOwnFields } from '../load-own-fields';
import { ownFacts } from '../own-facts';

vi.mock('../../../../../_api/own-fields', () => ({ fetchOwnFields: vi.fn() }));
vi.mock('../../../../../_api/people', () => ({ loadPerson: vi.fn() }));

const person = (ownFields?: { id: string; value: string | number }[]) =>
  vi.mocked(loadPerson).mockResolvedValue({ ok: true, data: aPerson({ ownFields }) });

beforeEach(() => {
  vi.mocked(fetchOwnFields).mockReset();
  vi.mocked(loadPerson).mockReset();
});

describe('the company\u2019s own fields for a person\u2019s page', () => {
  it('are what the API lists, in its order', async () => {
    person([]);
    vi.mocked(fetchOwnFields).mockResolvedValue({ ok: true, data: { items: [OFFICE, NUMBER] } });
    expect(await loadOwnFields(PERSON_ID)).toEqual({ kind: 'fields', fields: [OFFICE, NUMBER] });
  });

  it('are not asked for when the person\u2019s own answer says that there are none', async () => {
    person();
    expect(await loadOwnFields(PERSON_ID)).toBeNull();
    expect(fetchOwnFields).not.toHaveBeenCalled();
  });

  it('are not asked for when there is no such person, or no such address', async () => {
    vi.mocked(loadPerson).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await loadOwnFields(PERSON_ID)).toBeNull();
    expect(await loadOwnFields('not-an-id')).toBeNull();
    expect(loadPerson).toHaveBeenCalledTimes(1);
    expect(fetchOwnFields).not.toHaveBeenCalled();
  });

  it('are a problem to say, not a reason to lose the page, when they cannot be read', async () => {
    person([]);
    vi.mocked(fetchOwnFields).mockResolvedValue({
      ok: false,
      kind: 'unavailable',
      reason: 'network',
    });
    expect(await loadOwnFields(PERSON_ID)).toEqual({ kind: 'problem' });
  });
});

describe('what a person has in them', () => {
  const FIELDS = [START, OFFICE, HOURS, NUMBER];

  it('is said by the kind of each field, in the company\u2019s order', () => {
    const values = [
      { id: NUMBER.id, value: '00123' },
      { id: HOURS.id, value: 37.5 },
      { id: OFFICE.id, value: LISBON },
      { id: START.id, value: '2025-03-03' },
    ];
    expect(ownFacts(FIELDS, values)).toEqual({
      filled: [
        { id: START.id, name: 'Start date', text: '3 Mar 2025' },
        { id: OFFICE.id, name: 'Office', text: 'Lisbon' },
        { id: HOURS.id, name: 'Weekly hours', text: '37.5' },
        { id: NUMBER.id, name: 'Employee number', text: '00123' },
      ],
      empty: [],
    });
  });

  it('is a value also when it is zero', () => {
    expect(ownFacts([HOURS], [{ id: HOURS.id, value: 0 }]).filled[0]?.text).toBe('0');
  });

  it('names the fields without a value', () => {
    expect(ownFacts(FIELDS, [{ id: HOURS.id, value: 40 }]).empty).toEqual([
      'Start date',
      'Office',
      'Employee number',
    ]);
  });

  it('leaves out a value whose field or choice was deleted a moment ago', () => {
    const values = [
      { id: START.id, value: '2025-03-03' },
      { id: OFFICE.id, value: 'aaaaaaaa-0000-4000-8000-000000000199' },
    ];
    expect(ownFacts([OFFICE], values)).toEqual({ filled: [], empty: ['Office'] });
  });
});
