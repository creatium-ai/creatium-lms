import { describe, expect, it } from 'vitest';
import {
  NewSavedReportBody,
  REPORT_FIELD_LABELS,
  REPORT_FIELDS,
  SavedReportSeen,
} from '../saved-reports.js';

const ID = '5f0c8a52-7c1e-4e0b-9f1d-3a2b4c5d6e7f';
const GIVEN = {
  ...{ name: 'Who is late', status: 'late', shared: false },
  ...{ unitId: null, groupId: null, courseId: null, fields: ['name', 'course'] },
};
const made = (more: object) => NewSavedReportBody.safeParse({ ...GIVEN, key: ID, ...more });

describe('a saved report', () => {
  it('keeps the columns in the order that was asked for', () => {
    expect(made({ fields: ['overdue', 'name'] }).data?.fields).toEqual(['overdue', 'name']);
  });

  it.each([
    ['no name', { name: ' ' }],
    ['a name on two lines', { name: 'One\nTwo' }],
    ['no column', { fields: [] }],
    ['a column twice', { fields: ['name', 'name'] }],
    ['a column nobody knows', { fields: ['email'] }],
    ['a status nobody knows', { status: 'lazy' }],
    ['a team and a group', { unitId: ID, groupId: ID }],
    ['a field nobody asked for', { ownerId: ID }],
  ])('is refused with %s', (_why, more) => {
    expect(made(more).success).toBe(false);
  });

  it('has a word for every column', () => {
    expect(Object.keys(REPORT_FIELD_LABELS).sort()).toEqual([...REPORT_FIELDS].sort());
  });

  it('is deleted only as it was seen', () => {
    expect(SavedReportSeen.parse({ revision: '3' })).toEqual({ revision: 3 });
    expect(SavedReportSeen.safeParse({}).success).toBe(false);
    expect(SavedReportSeen.safeParse({ revision: '-1' }).success).toBe(false);
  });
});
