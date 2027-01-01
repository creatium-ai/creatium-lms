/** The fields of a person a screen can put an error on. Shared by the server and the forms. */
export const FIELDS = ['displayName', 'email'] as const;
export type Field = (typeof FIELDS)[number];

/** One of the company's own fields, by its id. */
export type OwnKey = `own:${string}`;
/** Who they report to and since when they work here, by their names in the API. */
export const WORK_FIELDS = ['directManagerId', 'startDate'] as const;
export type WorkKey = (typeof WORK_FIELDS)[number];
export type EditKey = Field | WorkKey | OwnKey;

export const isWorkKey = (name: string): name is WorkKey =>
  (WORK_FIELDS as readonly string[]).includes(name);

export const ownKey = (id: string): OwnKey => `own:${id}`;
