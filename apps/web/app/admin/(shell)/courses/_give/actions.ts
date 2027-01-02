'use server';

import { findEveryone, type Everyone } from './everyone';
import { countChoice, saveChoice, type Counted, type Saved } from './send';

// Server actions, so Next.js checks that a call comes from this site before it runs. The
// arguments are typed for the screens only: each is read again as untrusted input.
export async function findEveryoneAction(from: unknown): Promise<Everyone> {
  return findEveryone(from);
}

export async function countChoiceAction(choice: unknown): Promise<Counted> {
  return countChoice(choice);
}

export async function saveChoiceAction(choice: unknown): Promise<Saved> {
  return saveChoice(choice);
}
