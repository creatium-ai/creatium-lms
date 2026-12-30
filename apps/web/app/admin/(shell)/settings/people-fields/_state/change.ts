import { oneSpelling, type OwnField, type OwnFieldChangesBody } from '@open-lms/contracts';
import type { Part } from '../../../courses/_form/keep-parts';
import { quoted } from '../../../courses/_form/their-changes';
import { CHOICES, MANAGERS_SEE, NAME, UNIQUE } from '../_copy/form';
import type { FieldDraft } from './draft';

/** A field as the form shows it. Each choice keeps its id, by which the ones that stay are named. */
export const valuesOf = (field: OwnField): FieldDraft => ({
  name: field.name,
  kind: field.kind,
  choices: field.options.map(({ id, name }) => ({ key: id, name })),
  isUnique: field.isUnique,
  managersSee: field.managersSee,
});

/** What was typed, as a save stores it: so what comes to the same is no change. */
export const cleaned = (draft: FieldDraft): FieldDraft => ({
  ...draft,
  name: oneSpelling(draft.name),
  choices: draft.choices
    .map(({ key, name }) => ({ key, name: oneSpelling(name) }))
    .filter(({ name }) => name !== ''),
});

const onOff = (isOn: boolean): string => (isOn ? 'on' : 'off');

/** What can be changed of a field. */
export const PARTS: readonly Part<FieldDraft>[] = [
  { label: NAME, fields: ['name'], say: ({ name }) => quoted(name) },
  {
    label: CHOICES,
    fields: ['choices'],
    isSame: (one, other) => JSON.stringify(one.choices) === JSON.stringify(other.choices),
    say: ({ choices }) => quoted(choices.map(({ name }) => name).join(', ')),
  },
  { label: UNIQUE.label, fields: ['isUnique'], say: ({ isUnique }) => onOff(isUnique) },
  {
    label: MANAGERS_SEE.label,
    fields: ['managersSee'],
    say: ({ managersSee }) => onOff(managersSee),
  },
];

/** The change as the API takes it, made from the field as it was last read. */
export function bodyOfChange(
  { name, choices, isUnique, managersSee }: Partial<FieldDraft>,
  { revision, options }: OwnField,
): OwnFieldChangesBody {
  const isThere = (key: string) => options.some(({ id }) => id === key);
  return {
    revision,
    ...(name === undefined ? {} : { name }),
    ...(choices && {
      options: choices.map((one) =>
        isThere(one.key) ? { id: one.key, name: one.name } : { key: one.key, name: one.name },
      ),
    }),
    // It can only be turned off.
    ...(isUnique === false ? { isUnique } : {}),
    ...(managersSee === undefined ? {} : { managersSee }),
  };
}
