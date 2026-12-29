import { expect, it } from 'vitest';
import { ConnectorAppState } from '../connectors.js';

const state = {
  provider: 'google_drive',
  name: 'Google Drive',
  returnUrl: 'https://lms.example.test/connections/return',
  clientId: 'client',
  readyMade: false,
  uses: 'own',
  savedAt: '2026-12-01T09:00:00.000Z',
  people: 3,
  lastSyncedAt: null,
};

it('reads the answer of an API that does not say yet whether an app is refused', () => {
  expect(ConnectorAppState.parse(state).refused).toBe(false);
  expect(ConnectorAppState.parse({ ...state, refused: true }).refused).toBe(true);
});
