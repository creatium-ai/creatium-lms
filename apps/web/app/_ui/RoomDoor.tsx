'use client';

import { ROOM_OPENS_MINUTES } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { enterRoom, useRoomState, type RoomAnswer, type RoomTrouble } from './meeting-room';

export const ROOM_COPY = {
  join: 'Join online',
  joining: 'Opening',
  early: `You can join online from ${ROOM_OPENS_MINUTES} minutes before the start.`,
} as const;
export const ROOM_TROUBLE: Readonly<Record<RoomTrouble, string>> = {
  closed: 'The meeting room is not open for you now. Reload to see the date as it is.',
  failed: 'The meeting room could not be opened. Try again in a moment.',
};

interface RoomDoorProps {
  date: { startsAt: string; endsAt: string; canceled: boolean };
  /** Asks for the address, for this person and this moment. */
  ask: () => Promise<RoomAnswer>;
}

/** The way into the meeting room of a date. Nothing once it is over. */
export function RoomDoor({ date, ask }: RoomDoorProps): JSX.Element | null {
  const state = useRoomState(date);
  const [opening, setOpening] = useState(false);
  const [trouble, setTrouble] = useState<RoomTrouble | null>(null);
  if (state === 'over') {
    return null;
  }
  if (state === 'early') {
    return <p>{ROOM_COPY.early}</p>;
  }
  const join = async (): Promise<void> => {
    setOpening(true);
    setTrouble(null);
    setTrouble(await enterRoom(ask));
    setOpening(false);
  };
  return (
    <div>
      <Button size="sm" loading={opening} busyLabel={ROOM_COPY.joining} onClick={() => void join()}>
        {ROOM_COPY.join}
      </Button>
      {trouble ? <p role="alert">{ROOM_TROUBLE[trouble]}</p> : null}
    </div>
  );
}
