import { describe, expect, it } from 'vitest';
import { movePauseHours } from '../settings.js';

describe('how long a company may stay paused', () => {
  it('is 12 hours unless the operator says otherwise', () => {
    expect(movePauseHours({})).toBe(12);
    expect(movePauseHours({ MOVE_PAUSE_HOURS: '' })).toBe(12);
    expect(movePauseHours({ MOVE_PAUSE_HOURS: '48' })).toBe(48);
  });

  it.each(['0', '-1', '1.5', '169', 'never'])('is never %s', (hours) => {
    expect(() => movePauseHours({ MOVE_PAUSE_HOURS: hours })).toThrow('from 1 to 168');
  });
});
