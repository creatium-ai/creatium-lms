import { type ownFields } from '../schema.js';

type Stored = typeof ownFields.$inferSelect;
export type OwnFieldAboutName = Stored['about'];

export interface OwnFieldOption {
  id: string;
  name: string;
}

export interface OwnFieldRow extends Pick<
  Stored,
  'id' | 'about' | 'name' | 'kind' | 'isUnique' | 'managersSee' | 'revision'
> {
  /** In order. Empty for a field that is no list. */
  options: OwnFieldOption[];
}

export interface NewOwnField extends Pick<
  Stored,
  'about' | 'name' | 'kind' | 'isUnique' | 'managersSee'
> {
  options?: readonly string[];
  /** The same one again is the same field, for a request whose answer was lost. */
  key?: string;
}

/** A choice that stays, by its id, or a new one, by a key that is the same when it is sent again. */
export interface GivenOption {
  id?: string;
  key?: string;
  name: string;
}

export interface OwnFieldChanges {
  /** The one the sender saw. */
  revision: number;
  name?: string;
  /** All of them, in order. One that is left out is deleted. */
  options?: readonly GivenOption[];
  isUnique?: false;
  managersSee?: boolean;
  /** Stands for the people the sender knows to lose a choice that is left out. */
  seenPeopleHash?: string;
}

/** Passed in, so this package keeps no list of what the pages call things. */
export interface OwnFieldRules {
  /** How many fields a company can have about one thing. */
  limit: number;
  isReserved: (about: OwnFieldAboutName, name: string) => boolean;
}

/**
 * `changed`: it is not what the sender saw. `not_a_list`: it has no choices. `busy`: somebody else
 * held the fields of the company for too long. After any of them nothing was written.
 */
export type OwnFieldRefusal =
  | 'not_found'
  | 'name_taken'
  | 'name_reserved'
  | 'too_many'
  /** It was made by this very request, and somebody deleted it since. */
  | 'deleted_meanwhile'
  /** A field was made with this key already, but not one like this. */
  | 'made_otherwise'
  | 'changed'
  | 'not_a_list'
  | 'no_such_option'
  | 'option_taken'
  /** People have a value in it, and not those the sender saw. */
  | 'in_use'
  /** The same for the choices that are left out. */
  | 'option_in_use'
  | 'busy';

/** A field, or a choice, and how many people have it. */
export interface InUse {
  name: string;
  people: number;
}

/** Who would lose what they have. */
export interface Lost {
  people: number;
  /** Stands for exactly these people, and what each has of the choices. Null for nobody. */
  peopleHash: string | null;
  /** The same by what it is, the most used first. */
  inUse: InUse[];
}

export interface OwnFieldRefused {
  ok: false;
  refused: OwnFieldRefusal;
  /** For the two that are in use. Left out when that began at this very moment. */
  lost?: Lost;
}
export type OwnFieldOutcome = { ok: true; field: OwnFieldRow } | OwnFieldRefused;
export type OwnFieldDeletion = { ok: true } | OwnFieldRefused;
/** What the sender saw of a field they delete. */
export interface OwnFieldSeenBefore {
  revision: number;
  /** Stands for the people the sender knows to lose their value. */
  peopleHash?: string;
}
/** The fields of a company, and what stands for them and their order. */
export interface OwnFieldsInOrder {
  fields: OwnFieldRow[];
  order: string;
}
export type OwnFieldOrderOutcome = ({ ok: true } & OwnFieldsInOrder) | OwnFieldRefused;
