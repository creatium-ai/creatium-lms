import { roomIsOpen } from '@open-lms/contracts';
import { useEffect, useState } from 'react';

/** An address is for the person who asked for it, now. It is never kept or shown. */
export type RoomAnswer = { url: string } | { trouble: RoomTrouble };
/** `closed`: it is not open now, or the person has no place. */
export type RoomTrouble = 'closed' | 'failed';

const LOOK_EVERY_MS = 10_000;

interface Times {
  startsAt: string;
  endsAt: string;
  canceled: boolean;
}

/** How the room of a date stands by the clock of this browser. The server decides. */
export function useRoomState(date: Times): 'early' | 'open' | 'over' {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), LOOK_EVERY_MS);
    return () => clearInterval(timer);
  }, []);
  if (roomIsOpen(date, now)) {
    return 'open';
  }
  return date.canceled || now >= Date.parse(date.endsAt) ? 'over' : 'early';
}

/**
 * Opens the room in a tab of its own. The tab is opened first, because a browser only allows it
 * right after the press. Where it does not, the room opens in this tab. Answers what went wrong.
 */
export async function enterRoom(ask: () => Promise<RoomAnswer>): Promise<RoomTrouble | null> {
  const tab = window.open('', '_blank');
  if (tab) {
    // The page of the meeting server gets no hold of this one.
    tab.opener = null;
  }
  const answer = await ask().catch((): RoomAnswer => ({ trouble: 'failed' }));
  if ('trouble' in answer) {
    tab?.close();
    return answer.trouble;
  }
  if (tab) {
    tab.location.replace(answer.url);
  } else {
    window.location.assign(answer.url);
  }
  return null;
}
