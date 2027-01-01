import 'server-only';
import { GROUP_LIMITS } from '@open-lms/contracts';
import { fetchGroups } from '../../../../_api/groups';
import { fetchOwnFields } from '../../../../_api/own-fields';
import type { PeopleChoices } from './people';

/** `null`: they could not be read just now. */
export type PeopleAnswer = PeopleChoices | null;

/** More groups than these are too many for one list to choose from. */
const PAGES = 20;

/** Every group by name. Undefined when they could not be read, empty for who may not. */
async function allGroups(): Promise<PeopleChoices['groups'] | undefined> {
  const found: { id: string; name: string }[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < PAGES; page += 1) {
    const query = { limit: String(GROUP_LIMITS.pageSize), ...(cursor && { cursor }) };
    const answer = await fetchGroups(new URLSearchParams(query).toString());
    if (!answer.ok) {
      return answer.kind === 'forbidden' ? [] : undefined;
    }
    found.push(...answer.data.items.map(({ id, name }) => ({ id, name })));
    cursor = answer.data.nextCursor;
    if (cursor === null) {
      break;
    }
  }
  return found;
}

/** The fields that can be asked about: a list, or text. */
async function allFields(): Promise<PeopleChoices['fields'] | undefined> {
  const answer = await fetchOwnFields();
  if (!answer.ok) {
    return answer.kind === 'forbidden' ? [] : undefined;
  }
  return answer.data.items.flatMap(({ id, name, kind, options }) => {
    if (kind === 'text') {
      return [{ id, name }];
    }
    const choices = options.map((option) => ({ id: option.id, name: option.name }));
    return kind === 'choice' ? [{ id, name, options: choices }] : [];
  });
}

/** What a lesson or a module can open for. The API answers only what the author may see. */
export async function loadPeopleChoices(): Promise<PeopleAnswer> {
  const [groups, fields] = await Promise.all([allGroups(), allFields()]);
  return groups && fields ? { groups, fields } : null;
}
