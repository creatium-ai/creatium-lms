import { OWN_VALUE_PROBLEMS, type PersonChangesBody } from '@open-lms/contracts';
import { z } from 'zod';
import type { Reason } from '../_person/rules';
import { ownKey, type OwnKey } from './fields';

// The API names a value by its place in what was sent.
const PLACE = /^(?:body\.)?ownFields\.(\d+)(?:\.value)?$/;

function at<T>(path: string, given: readonly T[]): T | undefined {
  const place = PLACE.exec(path)?.[1];
  return place === undefined ? undefined : given[Number(place)];
}

// Also read from a change that was refused as it came, so nothing about it is taken for granted.
const Named = z.object({ ownFields: z.array(z.object({ id: z.guid() })) });

/** The form's key of the value a path names, when it names one. */
export function ownKeyAt(path: string, changes: unknown): OwnKey | undefined {
  const named = Named.safeParse(changes);
  const given = named.success ? at(path, named.data.ownFields) : undefined;
  return given && ownKey(given.id);
}

const REASONS: Readonly<Record<string, Reason>> = {
  [OWN_VALUE_PROBLEMS.taken]: 'own_taken',
  [OWN_VALUE_PROBLEMS.changedSince]: 'own_moved',
  [OWN_VALUE_PROBLEMS.fieldGone]: 'own_field_gone',
  [OWN_VALUE_PROBLEMS.choiceGone]: 'own_choice_gone',
};

export interface OwnRefusal {
  reason: Reason;
  /** Where to say it. None when two people saved at one moment: then nobody knows which it was. */
  keys: OwnKey[];
}

/** Why values were refused as things stand (409). Null: it was not about them. */
export function whyOwnRefused(
  changes: PersonChangesBody,
  paths: readonly string[],
): OwnRefusal | null {
  const keys = paths.flatMap((path) => ownKeyAt(path, changes) ?? []);
  const reason = paths.flatMap((path) => REASONS[path] ?? [])[0];
  if (reason) {
    return { reason, keys };
  }
  // A reason that this page does not know is said in general, and guessed at no field.
  return keys.length > 0 ? { reason: 'conflict', keys: [] } : null;
}
