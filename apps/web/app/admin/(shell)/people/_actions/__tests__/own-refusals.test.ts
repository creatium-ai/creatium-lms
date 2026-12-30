// @vitest-environment node
import { OWN_VALUE_PROBLEMS, type OwnValue } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../../../test/me';
import { HOURS, LISBON, NUMBER, OFFICE } from '../../../../../../test/own-fields';
import { aPerson, PERSON_ID } from '../../../../../../test/people';
import { loadMe } from '../../../../../_api/me';
import { fetchPerson, updatePerson } from '../../../../../_api/people';
import { changePerson } from '../change';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/people', () => ({ fetchPerson: vi.fn(), updatePerson: vi.fn() }));

const CHANGES = {
  ownFields: [
    { id: HOURS.id, value: 20 },
    { id: NUMBER.id, value: 'E-2' },
    { id: OFFICE.id, value: LISBON },
  ],
  was: {
    ownFields: [
      { id: HOURS.id, value: 40 },
      { id: NUMBER.id, value: null },
      { id: OFFICE.id, value: null },
    ],
  },
};
const NOW: OwnValue[] = [{ id: HOURS.id, value: 30 }];
const placeOf = (n: number) => `body.ownFields.${n}.value`;

/** The answer of the API to that change. Null: they could not be read again after it. */
function refusedWith(paths: string[], now: OwnValue[] | null = NOW) {
  vi.mocked(updatePerson).mockResolvedValue({ ok: false, kind: 'conflict', paths });
  vi.mocked(fetchPerson).mockResolvedValue(
    now
      ? { ok: true, data: aPerson({ ownFields: now }) }
      : { ok: false, kind: 'unavailable', reason: 'network' },
  );
  return changePerson(PERSON_ID, { kind: 'edit', changes: CHANGES });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadMe).mockResolvedValue(signedInAs('admin'));
});

describe('why a value was not saved', () => {
  it.each([
    [OWN_VALUE_PROBLEMS.changedSince, 'own_moved'],
    [OWN_VALUE_PROBLEMS.taken, 'own_taken'],
    [OWN_VALUE_PROBLEMS.choiceGone, 'own_choice_gone'],
    [OWN_VALUE_PROBLEMS.fieldGone, 'own_field_gone'],
  ])('is what the API says, at its places: %s', async (said, reason) => {
    expect(await refusedWith([placeOf(0), placeOf(2), said])).toEqual({
      ...{ kind: 'refused', reason, person: aPerson({ ownFields: NOW }) },
      keys: [`own:${HOURS.id}`, `own:${OFFICE.id}`],
    });
  });

  it('can have no place, when two people saved at one moment', async () => {
    expect(await refusedWith([OWN_VALUE_PROBLEMS.taken])).toMatchObject({
      reason: 'own_taken',
      keys: [],
    });
  });

  it('is still known when the person cannot be read again', async () => {
    const paths = [placeOf(0), OWN_VALUE_PROBLEMS.changedSince];
    expect(await refusedWith(paths, null)).toMatchObject({ reason: 'own_moved', person: null });
  });

  it('is not guessed when the API says one that this page does not know', async () => {
    expect(await refusedWith([placeOf(1), 'own_value.something_new'])).toMatchObject({
      reason: 'conflict',
      keys: [],
    });
  });

  it('is that it is wrong, by its place in what was sent', async () => {
    vi.mocked(updatePerson).mockResolvedValue({
      ok: false,
      kind: 'invalid',
      paths: ['body.ownFields.2.value'],
    });
    expect(await changePerson(PERSON_ID, { kind: 'edit', changes: CHANGES })).toEqual({
      kind: 'invalid',
      fields: [`own:${OFFICE.id}`],
    });
  });

  it('is said without asking the API when it can be told before', async () => {
    const ownFields = [
      { id: HOURS.id, value: 20 },
      { id: NUMBER.id, value: 'x'.repeat(201) },
    ];
    expect(await changePerson(PERSON_ID, { kind: 'edit', changes: { ownFields } })).toEqual({
      kind: 'invalid',
      fields: [`own:${NUMBER.id}`],
    });
    expect(updatePerson).not.toHaveBeenCalled();
  });
});
