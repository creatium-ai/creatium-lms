import { expect, it } from 'vitest';
import { EMPTY_FORM } from '../../_form/course-form';
import { adoptUntouched } from '../draft-retry';

const before = { ...EMPTY_FORM, title: 'Course', description: 'Original notes', category: 'Sales' };
const edited = { ...before, title: 'My title', coverPhoto: 'desk-forest' } as const;
const now = { ...before, title: 'Their title', description: 'Their notes', category: '' };

it('keeps edits and picks up an untouched description and category removal', () => {
  expect(adoptUntouched(edited, now, before)).toEqual({
    values: { ...edited, description: 'Their notes', category: '' },
    hasOthers: true,
  });
});

it('keeps the form as typed when the original values are uncertain', () => {
  expect(adoptUntouched(edited, now)).toEqual({ values: edited, hasOthers: false });
});
