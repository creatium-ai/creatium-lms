import { describe, expect, it } from 'vitest';
import { timeText, zoneText } from '../session-time';

// Intl puts a narrow space before AM.
const plain = (text: string) => text.replaceAll(/\s/g, ' ');
const at = (startsAt: string, endsAt: string, zone: string) =>
  plain(timeText({ startsAt, endsAt }, zone));

describe('when a date is', () => {
  it('is said in the zone of the reader', () => {
    const times = ['2027-05-04T08:00:00Z', '2027-05-04T10:00:00Z'] as const;
    expect(at(...times, 'Europe/Berlin')).toBe('Tue, May 4, 2027, 10:00 AM to 12:00 PM');
    expect(at(...times, 'America/Los_Angeles')).toBe('Tue, May 4, 2027, 1:00 AM to 3:00 AM');
  });

  it('names the second day when it ends on another one', () => {
    expect(at('2027-05-04T20:00:00Z', '2027-05-05T01:00:00Z', 'UTC')).toBe(
      'Tue, May 4, 2027, 8:00 PM to Wed, May 5, 2027, 1:00 AM',
    );
  });

  it('names the zone by its place', () => {
    expect(zoneText('America/New_York')).toBe('New York time');
    expect(zoneText('UTC')).toBe('UTC');
    expect(zoneText('Etc/GMT+5')).toBe('Etc/GMT+5');
  });
});
