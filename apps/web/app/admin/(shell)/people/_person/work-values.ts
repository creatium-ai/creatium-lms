import { StartDate, type Person } from '@open-lms/contracts';
import type { Part } from '../../courses/_form/keep-parts';
import { quoted } from '../../courses/_form/their-changes';
import type { WorkKey } from '../_actions/fields';
import { nameOf } from '../_copy/people';
import { dayText } from './own-facts';
import type { PersonEdit } from './rules';

type Work = NonNullable<Person['work']>;
/** Who someone reports to and since when they work here, each as text. */
export type WorkTexts = Record<WorkKey, string>;

/** A person as one text, so the form has their name to say also when someone else chose them. */
export const personText = (id: string, name: string): string => `${id} ${name}`;
/** The two parts of that text. Both empty for nobody. */
export function personIn(text: string): { id: string; name: string } {
  const at = text.indexOf(' ');
  return at < 0 ? { id: '', name: '' } : { id: text.slice(0, at), name: text.slice(at + 1) };
}

export const managerName = ({ displayName, email }: NonNullable<Work['directManager']>): string =>
  nameOf({ name: displayName, email });

export const workTexts = ({ work }: Pick<Person, 'work'>): WorkTexts => ({
  directManagerId: work?.directManager
    ? personText(work.directManager.id, managerName(work.directManager))
    : '',
  startDate: work?.startDate ?? '',
});

const isSameManager = (one: WorkTexts, other: WorkTexts): boolean =>
  personIn(one.directManagerId).id === personIn(other.directManagerId).id;

/** What can be changed of it. Nothing for who is not told of it. */
export const workParts = ({ work }: Pick<Person, 'work'>): Part<WorkTexts>[] =>
  work
    ? [
        {
          label: 'Direct manager',
          fields: ['directManagerId'],
          isSame: isSameManager,
          say: ({ directManagerId }) => quoted(personIn(directManagerId).name),
        },
        {
          label: 'Start date',
          fields: ['startDate'],
          say: ({ startDate }) => quoted(startDate && dayText(startDate)),
        },
      ]
    : [];

/** The texts as the API takes them: an empty one takes the thing away. */
export const workEdit = ({
  directManagerId: manager,
  startDate,
}: Partial<WorkTexts>): Pick<PersonEdit, WorkKey> => ({
  ...(manager === undefined ? {} : { directManagerId: personIn(manager).id || null }),
  ...(startDate === undefined ? {} : { startDate: startDate || null }),
});

export const canStart = (day: string): boolean => day === '' || StartDate.safeParse(day).success;
