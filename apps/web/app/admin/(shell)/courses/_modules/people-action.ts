'use server';

import { loadPeopleChoices, type PeopleAnswer } from './people-choices';

// A server action, so Next.js checks that a call comes from this site before it runs.
export async function peopleChoicesAction(): Promise<PeopleAnswer> {
  return loadPeopleChoices();
}
