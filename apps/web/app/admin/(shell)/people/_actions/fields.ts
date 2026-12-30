/** The fields of a person a screen can put an error on. Shared by the server and the forms. */
export const FIELDS = ['displayName', 'email'] as const;
export type Field = (typeof FIELDS)[number];

/** One of the company's own fields, by its id. */
export type OwnKey = `own:${string}`;
export type EditKey = Field | OwnKey;

export const ownKey = (id: string): OwnKey => `own:${id}`;
