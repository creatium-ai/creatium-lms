import { describe, expect, it } from 'vitest';
import { AddSessionDateBody, meetingAddressOf, MeetingServerBody, roomIsOpen } from '../index.js';

describe('the address of a meeting server', () => {
  it.each([
    ['https://meet.example.test/bigbluebutton/', 'https://meet.example.test/bigbluebutton'],
    [' https://MEET.example.test/bigbluebutton/api/ ', 'https://meet.example.test/bigbluebutton'],
    ['https://meet.example.test', 'https://meet.example.test/bigbluebutton'],
    ['https://meet.example.test:8443/rooms', 'https://meet.example.test:8443/rooms'],
  ])('is kept as the server is called: %s', (given, address) => {
    expect(meetingAddressOf(given)).toBe(address);
  });

  it.each([
    '',
    'meet.example.test',
    'http://meet.example.test/bigbluebutton',
    'ftp://meet.example.test',
    'https://user:pass@meet.example.test',
    'https://meet.example.test/?a=1',
    'https://meet.example.test/#a',
  ])('is refused as anything but plain https: %s', (address) => {
    expect(meetingAddressOf(address)).toBeUndefined();
    expect(MeetingServerBody.safeParse({ address }).success).toBe(false);
  });

  it.each(['', 'short', 'two words of secret', 'secret-1\r\nx: 1', 'x'.repeat(501)])(
    'goes with no secret like %j',
    (secret) => {
      const sent = { address: 'https://meet.example.test', secret };
      expect(MeetingServerBody.safeParse(sent).success).toBe(false);
    },
  );
});

describe('a date in the meeting room', () => {
  const date = {
    id: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01',
    startsAt: '2090-05-04T08:00:00Z',
    endsAt: '2090-05-04T09:00:00Z',
    timeZone: 'Europe/Berlin',
    place: null,
    link: null,
    places: null,
    leader: null,
  };
  const isTaken = (more: object) => AddSessionDateBody.safeParse({ ...date, ...more }).success;

  it('needs no place and no link, and takes no link besides', () => {
    expect(isTaken({})).toBe(false);
    expect(isTaken({ meetingRoom: false })).toBe(false);
    expect(isTaken({ meetingRoom: true })).toBe(true);
    expect(isTaken({ meetingRoom: true, place: 'Room 4' })).toBe(true);
    expect(isTaken({ meetingRoom: true, link: 'https://meet.example.test' })).toBe(false);
  });

  it.each([
    ['07:44:59', false],
    ['07:45:00', true],
    ['08:59:59', true],
    ['09:00:00', false],
  ])('is open at %s: %s', (time, open) => {
    const now = Date.parse(`2090-05-04T${time}Z`);
    expect(roomIsOpen({ ...date, canceled: false }, now)).toBe(open);
    expect(roomIsOpen({ ...date, canceled: true }, now)).toBe(false);
  });
});
