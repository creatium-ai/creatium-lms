import type { ConnectorAppState } from '@open-lms/contracts';

/** A connector this install has, added or not. */
export interface Source {
  id: string;
  name: string;
  added: boolean;
  lastSyncedAt: string | null;
  /** The provider refused the app itself, and nobody was read through it since. */
  refused: boolean;
  people: number;
  clientId: string | null;
  /** It can be turned on without entering anything. */
  readyMade: boolean;
  uses: ConnectorAppState['uses'];
  /** Which app this page shows, so an older page cannot undo a newer change. */
  savedAt: string | null;
  returnUrl: string;
}

export const sourceOf = ({ provider, ...app }: ConnectorAppState): Source => ({
  ...app,
  id: provider,
  added: app.uses !== null,
});

/** It is on with a ready-made app that the server does not have any more. */
export const isLost = ({ uses, readyMade }: Source): boolean => uses === 'ready_made' && !readyMade;
