'use client';

import { ConversationMessages, type Message, type SentMessage } from '@open-lms/contracts';
import { useEffect, useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { callLearnerApi } from '../../../_client/learner-api';
import { useUnread } from '../../notifications/Bell';
import { readTo } from '../actions';

export const LOOK_EVERY_MS = 20_000;

const newestFirst = (one: Message, other: Message): number =>
  Date.parse(other.at) - Date.parse(one.at);

/** The newest messages laid over the ones shown. What lies between two far pages is not guessed. */
export function withNewest(
  shown: ConversationMessages,
  fresh: ConversationMessages,
): ConversationMessages {
  const known = new Set(shown.items.map(({ id }) => id));
  if (!fresh.items.some(({ id }) => known.has(id))) {
    return fresh;
  }
  const again = new Set(fresh.items.map(({ id }) => id));
  const kept = shown.items.filter(({ id }) => !again.has(id));
  const items = [...fresh.items, ...kept].sort(newestFirst);
  return { ...fresh, items, nextCursor: shown.nextCursor };
}

const readPage = (id: string, cursor?: string) =>
  callLearnerApi({
    method: 'GET',
    path: `/me/messages/${id}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
    shape: ConversationMessages,
  });

/** Looks for news while the page is seen, and at once when it is seen again. */
function useLooking(look: () => Promise<void>): void {
  const latest = useRef(look);
  useEffect(() => {
    latest.current = look;
  });
  useEffect(() => {
    const ifSeen = () => {
      if (document.visibilityState === 'visible') {
        void latest.current();
      }
    };
    const timer = setInterval(ifSeen, LOOK_EVERY_MS);
    document.addEventListener('visibilitychange', ifSeen);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', ifSeen);
    };
  }, []);
}

/**
 * How far I have read: to the newest message the server showed here, whoever wrote it. One of the
 * other person that came just before mine lies under it. My own, before that, may hide one I have
 * not seen yet, so a message I just sent counts with the next look.
 */
const readSoFar = ({ items }: ConversationMessages): string | undefined =>
  items.some(({ mine }) => !mine) ? items[0]?.id : undefined;

/** Says what was read, once for each message. */
function useReading(id: string, messageId: string | undefined): void {
  const { reload } = useUnread();
  const markStale = useFreshAfterLeaving();
  useEffect(() => {
    if (messageId === undefined) {
      return;
    }
    void readTo({ id, messageId })
      .then(() => {
        markStale();
        reload();
      })
      // The next message says it again.
      .catch(() => undefined);
  }, [id, messageId, reload, markStale]);
}

export function useConversation(id: string, first: ConversationMessages) {
  const [page, setPage] = useState(first);
  const [seen, setSeen] = useState(first);
  const [failed, setFailed] = useState(false);
  async function look(): Promise<void> {
    const result = await readPage(id);
    if (result.ok) {
      setPage((shown) => withNewest(shown, result.data));
      setSeen(result.data);
    }
  }
  async function older(cursor: string): Promise<void> {
    const result = await readPage(id, cursor);
    setFailed(!result.ok);
    if (result.ok) {
      const { items, nextCursor } = result.data;
      setPage((shown) => ({ ...shown, items: [...shown.items, ...items], nextCursor }));
    }
  }
  const add = ({ id: sentId, text, at }: SentMessage) => {
    const message = { id: sentId, mine: true, text, at };
    setPage((shown) => ({ ...shown, items: [message, ...shown.items] }));
  };
  useLooking(look);
  useReading(id, readSoFar(seen));
  return { page, failed, look, older, add };
}
