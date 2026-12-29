import type { WaitingChange } from '@open-lms/contracts';

export const CHANGE_ID = '7a9f2c1e-0000-4000-8000-000000000001';

/** A new module that Claude asked for. */
export const aWaitingChange = (changes: Partial<WaitingChange> = {}): WaitingChange => ({
  id: CHANGE_ID,
  kind: 'new_module',
  name: 'Exits',
  askedBy: 'Ada Example',
  assistant: 'claude',
  askedAt: '2026-01-05T09:00:00.000Z',
  shown: { before: null, after: { title: 'Exits', position: 1 } },
  ...changes,
});

/** New details, with an old side. */
export const newDetails = (changes: Partial<WaitingChange> = {}): WaitingChange =>
  aWaitingChange({
    id: '7a9f2c1e-0000-4000-8000-000000000002',
    kind: 'details',
    name: 'Fire safety',
    assistant: 'chatgpt',
    shown: {
      before: { title: 'Fire safety', objectives: ['Find the exit'] },
      after: { title: 'Fire drill', objectives: [] },
    },
    ...changes,
  });
