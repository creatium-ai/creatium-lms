import { describe, expect, it } from 'vitest';
import { NUMBER, OFFICE } from '../../../../../../../test/own-fields';
import { bodyOfChange, valuesOf } from '../change';

const [BERLIN, LISBON] = OFFICE.options;
const FIELD = { ...OFFICE, revision: 4 };
const NEW = 'bbbbbbbb-0000-4000-8000-000000000001';

describe('what a change of a field sends', () => {
  it('is only what was changed, with the version that was seen', () => {
    expect(bodyOfChange({ name: 'Site' }, FIELD)).toEqual({ revision: 4, name: 'Site' });
    expect(bodyOfChange({ managersSee: false }, FIELD)).toEqual({
      revision: 4,
      managersSee: false,
    });
    expect(bodyOfChange({ isUnique: false }, { ...NUMBER, revision: 1 })).toEqual({
      revision: 1,
      isUnique: false,
    });
  });

  it('is the whole list: who stays by its id, and who is new by its key', () => {
    const choices = [
      { key: LISBON?.id ?? '', name: 'Lisboa' },
      { key: NEW, name: 'Porto' },
    ];
    expect(bodyOfChange({ choices }, FIELD).options).toEqual([
      { id: LISBON?.id, name: 'Lisboa' },
      { key: NEW, name: 'Porto' },
    ]);
  });

  it('makes a choice again that somebody deleted meanwhile and I kept', () => {
    const { choices } = valuesOf(FIELD);
    const now = { ...FIELD, options: BERLIN ? [BERLIN] : [] };
    expect(bodyOfChange({ choices }, now).options).toEqual([
      { id: BERLIN?.id, name: 'Berlin' },
      { key: LISBON?.id, name: 'Lisbon' },
    ]);
  });
});
