// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LISBON, OFFICE } from '../../../../../../../test/own-fields';
import {
  changeOwnField,
  deleteOwnField,
  fetchOwnFields,
  fetchOwnFieldUse,
} from '../../../../../../_api/own-fields';
import { changeField } from '../change-field';
import { askUse, deleteField } from '../delete-field';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../../_api/own-fields', () => ({
  changeOwnField: vi.fn(),
  deleteOwnField: vi.fn(),
  fetchOwnFields: vi.fn(),
  fetchOwnFieldUse: vi.fn(),
}));

const { id } = OFFICE;
const BERLIN = OFFICE.options[0]?.id ?? '';
const HASH = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);
const WITHOUT_LISBON = { revision: 0, options: [{ id: BERLIN, name: 'Berlin' }] };
const use = (people: number, options: { id: string; people: number }[] = []) =>
  vi.mocked(fetchOwnFieldUse).mockResolvedValue({
    ok: true,
    data: { people, peopleHash: people ? HASH : null, options },
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});

describe('changing a field', () => {
  it('is said with its new name', async () => {
    vi.mocked(changeOwnField).mockResolvedValue({ ok: true, data: { ...OFFICE, name: 'Site' } });
    expect(await changeField(id, { revision: 0, name: 'Site' })).toEqual({
      kind: 'changed',
      name: 'Site',
    });
  });

  it('is asked about when people have a choice that is left out, and only of that choice', async () => {
    vi.mocked(changeOwnField).mockResolvedValue({
      ok: false,
      kind: 'conflict',
      paths: ['people', 'seenPeopleHash'],
      peopleHash: OTHER,
    });
    use(5, [
      { id: BERLIN, people: 3 },
      { id: LISBON, people: 2 },
    ]);
    expect(await changeField(id, WITHOUT_LISBON)).toEqual({
      kind: 'people',
      lost: [{ id: LISBON, people: 2 }],
      peopleHash: OTHER,
    });
  });

  it.each([
    ['somebody changed it', undefined],
    ['a choice is gone', ['body.options']],
  ])('gives the field as it is now when %s', async (_name, paths) => {
    vi.mocked(changeOwnField).mockResolvedValue({ ok: false, kind: 'conflict', paths });
    const now = { ...OFFICE, revision: 3 };
    vi.mocked(fetchOwnFields).mockResolvedValue({ ok: true, data: { items: [now] } });
    expect(await changeField(id, WITHOUT_LISBON)).toEqual({ kind: 'moved', field: now });
  });

  it('says that the field is gone', async () => {
    vi.mocked(changeOwnField).mockResolvedValue({ ok: false, kind: 'conflict' });
    vi.mocked(fetchOwnFields).mockResolvedValue({ ok: true, data: { items: [] } });
    expect(await changeField(id, WITHOUT_LISBON)).toMatchObject({ reason: 'gone' });
    vi.mocked(changeOwnField).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await changeField(id, WITHOUT_LISBON)).toMatchObject({ reason: 'gone' });
  });

  it('says that a name is taken', async () => {
    vi.mocked(changeOwnField).mockResolvedValue({
      ok: false,
      kind: 'conflict',
      paths: ['body.name'],
    });
    expect(await changeField(id, { revision: 0, name: 'x' })).toMatchObject({
      reason: 'name_taken',
    });
    expect(fetchOwnFields).not.toHaveBeenCalled();
  });

  it('does not send what no form can send', async () => {
    expect(await changeField(id, { revision: 0, kind: 'date' })).toMatchObject({
      reason: 'failed',
    });
    expect(await changeField('../people', { revision: 0, name: 'x' })).toMatchObject({
      reason: 'failed',
    });
    expect(changeOwnField).not.toHaveBeenCalled();
  });
});

describe('deleting a field', () => {
  it('is asked with how many people have something in it', async () => {
    use(312);
    expect(await askUse(id)).toEqual({ kind: 'people', people: 312, peopleHash: HASH });
    use(0);
    expect(await askUse(id)).toEqual({ kind: 'people', people: 0, peopleHash: null });
  });

  it('takes the people that were seen with it', async () => {
    vi.mocked(deleteOwnField).mockResolvedValue({ ok: true, data: null });
    expect(await deleteField(id, { revision: 2, peopleHash: HASH })).toEqual({ kind: 'deleted' });
    expect(deleteOwnField).toHaveBeenCalledWith(id, { revision: 2, peopleHash: HASH });
  });

  it('is asked again when it is about other people by now', async () => {
    vi.mocked(deleteOwnField).mockResolvedValue({
      ok: false,
      kind: 'conflict',
      paths: ['people', 'seenPeopleHash'],
      peopleHash: HASH,
    });
    use(313);
    expect(await deleteField(id, { revision: 2, peopleHash: OTHER })).toEqual({
      kind: 'people',
      people: 313,
      peopleHash: HASH,
    });
  });

  it('is done when it is gone already, as after a lost answer', async () => {
    vi.mocked(deleteOwnField).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await deleteField(id, { revision: 2 })).toEqual({ kind: 'deleted' });
  });

  it('is not done when somebody changed the field since', async () => {
    vi.mocked(deleteOwnField).mockResolvedValue({ ok: false, kind: 'conflict' });
    expect(await deleteField(id, { revision: 2 })).toMatchObject({ reason: 'moved' });
  });
});
