import type { ConnectorAppState } from '@open-lms/contracts';

/** A connector this install has, added or not. */
export interface Source {
  id: string;
  name: string;
  added: boolean;
  lastSyncedAt: string | null;
  people: number;
  clientId: string | null;
  /** Which app this page shows, so an older page cannot undo a newer change. */
  savedAt: string | null;
  returnUrl: string;
}

export const sourceOf = ({ provider, uses, readyMade: _, ...app }: ConnectorAppState): Source => ({
  ...app,
  id: provider,
  added: uses !== null,
});
