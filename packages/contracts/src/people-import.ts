import { z } from 'zod';
import { SignInCode } from './people.js';

export const IMPORT_LIMITS = {
  bytes: 5 * 1024 * 1024,
  /** People one file may hold; the line that names the columns is not counted. */
  lines: 20_000,
  /** Lines a check answers with, besides those it refuses or changes: they are all there. */
  rowsShown: 500,
  /** People named as having a step left on the sign-in server. */
  codesShown: 50,
} as const;

/** The file is sent as it is, as the request's body. */
export const IMPORT_MEDIA_TYPE = 'text/csv';

// Not said by an API that is still older than the web that asks it, and that changes nobody.
const changedCount = z.number().int().min(0).default(0);

/** Why a file cannot be read at all: the `path` of the error's detail. */
export const IMPORT_FILE_PROBLEMS = [
  'file.empty',
  'file.encoding',
  'file.columns',
  'file.quotes',
  'file.lines',
  /** Not XML that can be read, or XML with a part that is never read, as a DOCTYPE. */
  'file.xml',
] as const;
export type ImportFileProblem = (typeof IMPORT_FILE_PROBLEMS)[number];

/** The detail of a 409 when the changes are no longer those the check showed. */
export const IMPORT_CHANGED_SINCE = 'file.changed_since';
/** The same when the company's own fields that the file fills are no longer those of the check. */
export const IMPORT_FIELDS_CHANGED = 'file.fields_changed';

/**
 * `changed`: someone with this email is here already, and the file says something new about them.
 * `existing`: they are here, and it does not.
 */
export const IMPORT_OUTCOMES = ['new', 'changed', 'existing', 'refused'] as const;
export const ImportOutcome = z.enum(IMPORT_OUTCOMES);
export type ImportOutcome = z.infer<typeof ImportOutcome>;

export const IMPORT_REASONS = [
  /** More cells than the first line names, as when a comma in a name is not in quotes. */
  'extra_cells',
  'no_email',
  'invalid_email',
  /** The same person is on an earlier line: by the same email, or by their name in a sync. */
  'duplicate',
  'invalid_name',
  'unknown_role',
  /** The caller may not give this role, or it is never given by a file. */
  'role_not_allowed',
  'unknown_team',
  /** Several teams have the name. Written with the one above, "Sales > North", it can be told. */
  'ambiguous_team',
  /** Nobody here or in the file has the email of the direct manager, or they are deactivated. */
  'unknown_manager',
  /** The direct manager is the person themselves. */
  'own_manager',
  /** The direct manager reports to the person, over one or more others. */
  'manager_loop',
  'people_limit',
  /** These are about someone who is here already, and whom a file does not change. */
  'deactivated',
  /** A directory keeps the name or the team the file would change, and would put it back. */
  'from_directory',
  /** They are in several teams, so a file cannot say which one to take them out of. */
  'several_teams',
  /** They may do more than the caller. */
  'above_you',
  /** They are not an admin, and a file does not make anyone here one. */
  'admin_role',
  /** These are about one of the company's own fields, or the start date. `reasonField` names it. */
  'own_invalid',
  /** Not digits and a point, or more digits than `OWN_VALUE_LIMITS` has. */
  'own_not_number',
  /** Not a day of the calendar, or written in a way that is not read. */
  'own_not_day',
  /** The day can be read in two ways, and no other day in the column tells which is meant. */
  'own_unclear_date',
  'own_unknown_choice',
  /** Somebody else has it, and no two people can. It is not said who. */
  'own_taken',
  /** Another line of the file gives it to somebody else, and no two people can have it. */
  'own_twice',
] as const;
export const ImportReason = z.enum(IMPORT_REASONS);
export type ImportReason = z.infer<typeof ImportReason>;

/**
 * What an import would make of one thing about a person. A name, a direct manager and a start date
 * are replaced, and a team takes the place of the one they have. A role is added, so `to` holds all of `from`. An empty list: none.
 */
export const ImportChange = z.object({
  what: z.enum(['name', 'team', 'role', 'direct_manager', 'start_date']),
  from: z.array(z.string()),
  to: z.array(z.string()),
});
export type ImportChange = z.infer<typeof ImportChange>;

/**
 * What becomes of one own field of the company: its place in `ownColumns`, what the person has now
 * or null, and what they get. A list and not names, as a file can hold 20 of these for each person.
 */
export const ImportOwnChange = z.tuple([
  z.number().int().min(0),
  z.string().nullable(),
  z.string(),
]);
export type ImportOwnChange = z.infer<typeof ImportOwnChange>;

/** How the file of the lines that were left out names these two columns. */
export const WORK_COLUMNS = {
  directManager: 'direct manager email',
  startDate: 'employment start date',
} as const;

/** One person of the file. Every cell is text as it was typed, whatever character it starts with. */
export const ImportRow = z.object({
  /** The line of the file it starts on; the first line is 1. */
  line: z.number().int().min(1),
  email: z.string(),
  displayName: z.string(),
  team: z.string(),
  role: z.string(),
  outcome: ImportOutcome,
  /** Set for `refused` only. */
  reason: ImportReason.optional(),
  /** The name of the own field, or of the start date, that the reason is about. */
  reasonField: z.string().optional(),
  /** The cells of `ownColumns`, in that order. Set for `refused` only, in a file that has some. */
  ownFields: z.array(z.string()).optional(),
  /** The cells of the direct manager and the start date. Set for `refused` only, when filled. */
  directManager: z.string().optional(),
  startDate: z.string().optional(),
  /** Set for `changed` only. */
  changes: z.array(ImportChange).optional(),
  /** The same for own fields. Left out when none of them changes. */
  ownChanges: z.array(ImportOwnChange).optional(),
});
export type ImportRow = z.infer<typeof ImportRow>;

// Included only when otherwise valid new people run out of places in this organisation.
const capacityRefusals = {
  peopleLimit: z.int().positive().optional(),
  overLimit: z.int().positive().optional(),
};

export const ImportCheckResponse = z.object({
  ...capacityRefusals,
  counts: z.object({
    new: z.number().int().min(0),
    changed: changedCount,
    existing: z.number().int().min(0),
    refused: z.number().int().min(0),
  }),
  /** `windows-1252` is a guess: names with letters outside Western Europe may read wrongly. */
  encoding: z.enum(['utf-8', 'utf-16', 'windows-1252']),
  /** Columns of the file that are not used, as it names them. */
  ignoredColumns: z.array(z.string()),
  /** The company's own fields that the file has a column for, in its order. Left out for none. */
  ownColumns: z.array(z.string()).optional(),
  /** Every refused line, every changed one, then the first of the others, each in file order. */
  rows: z.array(ImportRow),
  /** Lines that are new or existing and not in `rows`. */
  rowsLeftOut: z.number().int().min(0),
  /** Stands for exactly the changes shown. Set with `updateExisting` only. */
  changesKey: z.string().optional(),
  /** Stands for the fields of `ownColumns`. An older API does not say it. */
  columnsKey: z.string().optional(),
});
export type ImportCheckResponse = z.infer<typeof ImportCheckResponse>;

const key = z.string().regex(/^[\da-f]{64}$/);
const flag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

export const ImportCheckQuery = z.object({
  /** Also changes people who are here already. Without it they are counted and left as they are. */
  updateExisting: flag,
});
export type ImportCheckQuery = z.infer<typeof ImportCheckQuery>;

export const ImportQuery = ImportCheckQuery.extend({
  /** Leaves out the refused lines. Without it, one of them means nobody is imported. */
  skipRefused: flag,
  /**
   * The `changesKey` of the check. With it, people who are here are changed as the check showed, or
   * nothing at all is done when that is no longer the same. Used with `updateExisting` only.
   */
  changes: key.optional(),
  /**
   * The `columnsKey` of the check. With it nothing is done when the columns of the file now stand
   * for other fields, as when one was deleted: its column would be left out without a word.
   */
  columns: key.optional(),
});
export type ImportQuery = z.infer<typeof ImportQuery>;

/** Someone a person still has to look at on the sign-in server before their role works. */
export const ImportCodeLeft = z.object({
  id: z.guid(),
  email: z.string(),
  displayName: z.string().nullable(),
  state: SignInCode.shape.state.extract(['check_device', 'unconfirmed']),
});
export type ImportCodeLeft = z.infer<typeof ImportCodeLeft>;

/** How the sign-in server stands with the people an import gave a role that needs a code. */
export const ImportSignInCode = z.object({
  /** The sign-in server's own role, as whoever finishes by hand looks for it. */
  serverRole: z.string(),
  /** How many people it now asks for a code. */
  asked: z.number().int().min(0),
  /** How many have no account yet. The invite that makes it also turns the code on. */
  noAccount: z.number().int().min(0),
  /** Those with something left to do by hand, `check_device` first. */
  people: z.array(ImportCodeLeft),
  /** How many more there are than `people` holds. */
  more: z.number().int().min(0),
});
export type ImportSignInCode = z.infer<typeof ImportSignInCode>;

/** What was true at the moment of the import, which can differ from an earlier check. */
export const ImportResponse = z.object({
  ...capacityRefusals,
  added: z.number().int().min(0),
  changed: changedCount,
  existing: z.number().int().min(0),
  /** Refused lines that were left out. */
  skipped: z.number().int().min(0),
  /**
   * Left out when the install does not manage its sign-in accounts, or asks admins for no one-time
   * code: then nothing was done. It is told this once: a later check of the file does not know it.
   */
  signInCode: ImportSignInCode.optional(),
});
export type ImportResponse = z.infer<typeof ImportResponse>;
