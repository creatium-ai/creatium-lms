import { expect, it } from 'vitest';
import { createScorm2004Api } from '../../runtime/api.js';
import { summariseScorm2004Attempt } from '../summary.js';

const settings = { learnerId: 'learner-1', learnerName: 'Sam Sample' };

function reported(points: Record<string, string>) {
  const api = createScorm2004Api({ settings, now: () => 0 });
  expect(api.Initialize('')).toBe('true');
  for (const [field, value] of Object.entries(points)) {
    expect(api.SetValue(`cmi.score.${field}`, value)).toBe('true');
  }
  expect(api.Terminate('')).toBe('true');
  return summariseScorm2004Attempt(api.snapshot(), settings);
}

it('uses zero as the minimum when a quiz gives only points and a maximum', () => {
  expect(reported({ raw: '7.5', max: '12' })).toMatchObject({ scoreRaw: 7.5, scoreScaled: 0.625 });
});

it('places a zero score halfway up a scale that allows negative points', () => {
  expect(reported({ min: '-10', max: '10', raw: '0' })).toMatchObject({
    scoreRaw: 0,
    scoreScaled: 0.5,
  });
});
