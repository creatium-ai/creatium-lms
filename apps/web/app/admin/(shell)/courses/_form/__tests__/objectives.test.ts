import { describe, expect, it } from 'vitest';
import { aCourse } from '../../../../../../test/courses';
import { stillWrong } from '../../_new/still-wrong';
import { checkForm, EMPTY_FORM, errorsOfPaths, valuesOf } from '../course-form';
import { FIELD_ERRORS, objectiveError } from '../form-copy';

const check = (objectives: string) =>
  checkForm({ ...EMPTY_FORM, title: 'Price talk', objectives }, { contentOptional: true });
const sent = (objectives: string) => {
  const checked = check(objectives);
  return checked.ok ? checked.body.objectives : checked.errors;
};
const LONG = 'a'.repeat(161);

describe('what people will learn, typed one per line', () => {
  it('is sent as a list, without empty lines and with pasted tabs as spaces', () => {
    expect(sent(' Ask first \r\n\r\nListen\tlonger\n')).toEqual(['Ask first', 'Listen longer']);
  });

  it('is an empty list when nothing is typed, which takes the old ones away', () => {
    expect(sent(' \n ')).toEqual([]);
  });

  it('says when there are too many, and which line is too long', () => {
    expect(sent('One\n'.repeat(8))).toHaveLength(8);
    expect(sent('One\n'.repeat(9))).toEqual({ objectives: FIELD_ERRORS.objectives });
    expect(sent(`One\n\n${LONG}`)).toEqual({ objectives: objectiveError(3) });
  });

  it('shows what the server refused on the same field', () => {
    expect(errorsOfPaths(['body.objectives.1'])).toEqual({ objectives: objectiveError(2) });
    expect(errorsOfPaths(['body.objectives'])).toEqual({ objectives: FIELD_ERRORS.objectives });
  });

  it('names the line that is wrong now, while it is being put right', () => {
    const shown = { objectives: objectiveError(1) };
    expect(stillWrong(shown, check(`One\n${LONG}`))).toEqual({ objectives: objectiveError(2) });
    expect(stillWrong(shown, check('One'))).toEqual({});
  });

  it('is shown one per line when the course is changed', () => {
    expect(valuesOf(aCourse({ objectives: ['Ask', 'Listen'] })).objectives).toBe('Ask\nListen');
    expect(valuesOf(aCourse()).objectives).toBe('');
  });
});
