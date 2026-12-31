import type { OwnField } from '@open-lms/contracts';

const id = (n: number): string => `aaaaaaaa-0000-4000-8000-0000000001${n}`;

/** One of the company's own fields, changed by what a test passes. */
export const aField = (n: number, changes: Partial<OwnField> = {}): OwnField => ({
  id: id(n),
  about: 'person',
  name: `Field ${n}`,
  kind: 'text',
  options: [],
  isUnique: false,
  managersSee: false,
  revision: 0,
  ...changes,
});

export const NUMBER = aField(10, { name: 'Employee number', isUnique: true });
export const OFFICE = aField(11, {
  name: 'Office',
  kind: 'choice',
  options: [
    { id: id(21), name: 'Berlin' },
    { id: id(22), name: 'Lisbon' },
  ],
  managersSee: true,
});
export const LISBON = id(22);
export const START = aField(12, { name: 'Start date', kind: 'date' });
export const HOURS = aField(13, { name: 'Weekly hours', kind: 'number' });
