/** An AI assistant a signed-in person can act through. */
export type AuditVia = 'claude' | 'chatgpt';

/** Who made a change: a person, the install itself (no id), or a directory's sync key. */
export type AuditActor = {
  organisationId: string;
  requestId: string | null;
  via?: AuditVia;
} & ({ type?: 'person'; id: string | null } | { type: 'scim_token'; id: string });

export type ScimActor = Extract<AuditActor, { type: 'scim_token' }>;

/** For what the install or its operator does. */
export const nobodyIn = (organisationId: string): AuditActor => ({
  organisationId,
  id: null,
  requestId: null,
});
