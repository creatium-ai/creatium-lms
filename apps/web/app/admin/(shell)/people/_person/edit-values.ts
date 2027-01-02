import type { OwnField, Person } from '@open-lms/contracts';
import type { Change } from '../../../_form/save-seen';
import type { Part } from '../../courses/_form/keep-parts';
import { quoted } from '../../courses/_form/their-changes';
import { FIELDS, ownKey, WORK_FIELDS, type EditKey } from '../_actions/fields';
import { ownText } from './own-facts';
import { asStored, valueOf } from './own-values';
import type { PersonEdit } from './rules';
import { workEdit, workParts, workTexts } from './work-values';

/** All that is in the form, each as text. */
export type Values = Record<EditKey, string>;
type Errors = Partial<Values>;

/** Each as a save stores it. What is stored already can be older than that. */
export const cleaned = (values: Values, fields: readonly OwnField[]): Values => ({
  displayName: values.displayName.trim(),
  email: values.email.trim().toLowerCase(),
  directManagerId: values.directManagerId,
  startDate: values.startDate,
  ...Object.fromEntries(
    fields.map(({ id, kind }) => [ownKey(id), asStored(kind, values[ownKey(id)] ?? '')]),
  ),
});

export function valuesOf(person: Person, fields: readonly OwnField[]): Values {
  const held = (id: string) => person.ownFields?.find((one) => one.id === id)?.value ?? '';
  const own = Object.fromEntries(fields.map(({ id }) => [ownKey(id), String(held(id))]));
  const { displayName, email } = person;
  return cleaned({ displayName: displayName ?? '', email, ...workTexts(person), ...own }, fields);
}

const NAME: Part<Values> = {
  label: 'Name',
  fields: ['displayName'],
  say: ({ displayName }) => quoted(displayName),
};
const EMAIL: Part<Values> = {
  label: 'Email',
  fields: ['email'],
  say: ({ email }) => quoted(email),
};

const ownPart = (field: OwnField): Part<Values> => ({
  label: field.name,
  fields: [ownKey(field.id)],
  say: (values) => {
    const text = values[ownKey(field.id)];
    return quoted(text ? (ownText(field, text) ?? '') : '');
  },
});

/** What can be changed in the form. An email is fixed once its person has signed in. */
export const partsOf = (person: Person, fields: readonly OwnField[]): Part<Values>[] => [
  NAME,
  ...(person.hasSignedIn ? [] : [EMAIL]),
  ...(workParts(person) as Part<Values>[]),
  ...fields.map(ownPart),
];

/** Only send the values seen for the fields being changed. */
export function editOf(
  { was, ...change }: Change<Values>,
  fields: readonly OwnField[],
): PersonEdit {
  const own = fields.filter(({ id }) => change[ownKey(id)] !== undefined);
  const from = (values: Partial<Values>) =>
    own.map(({ id, kind }) => ({ id, value: valueOf(kind, values[ownKey(id)] ?? '') }));
  const seen = {
    ...(was.displayName === undefined ? {} : { displayName: was.displayName || null }),
    ...(was.email === undefined ? {} : { email: was.email }),
    ...workEdit(was),
    ...(own.length > 0 ? { ownFields: from(was) } : {}),
  };
  return {
    ...(change.displayName === undefined ? {} : { displayName: change.displayName }),
    ...(change.email === undefined ? {} : { email: change.email }),
    ...workEdit(change),
    ...(own.length > 0 ? { ownFields: from(change) } : {}),
    ...(Object.keys(seen).length > 0 ? { was: seen } : {}),
  };
}

/** The first field of the form that has an error. */
export const firstWrong = (errors: Errors, fields: readonly OwnField[]): EditKey | undefined =>
  [...FIELDS, ...WORK_FIELDS, ...fields.map(({ id }) => ownKey(id))].find(
    (key) => errors[key] !== undefined,
  );
