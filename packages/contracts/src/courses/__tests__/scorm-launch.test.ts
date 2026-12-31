import { expect, it } from 'vitest';
import { ScormLaunch } from '../scorm.js';

const launch = {
  scormVersion: '1.2',
  playerUrl: 'https://content.example.test/play/secret',
  expiresAt: '2026-01-01T00:00:00.000Z',
};

it('opens a launch from an API that knows nothing of the microphone, without it', () => {
  expect(ScormLaunch.parse(launch)).toEqual({ ...launch, mayRecord: false });
});

it('keeps the microphone of a lesson that may use it', () => {
  expect(ScormLaunch.parse({ ...launch, mayRecord: true }).mayRecord).toBe(true);
});
