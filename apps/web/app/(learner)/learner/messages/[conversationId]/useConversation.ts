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

/** Says that the newest message was read, once for each. */
function useReading(id: string, newest: Message | undefined): void {
  const { reload } = useUnread();
  const markStale = useFreshAfterLeaving();
  const messageId = newest?.mine === false ? newest.id : undefined;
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
  const [failed, setFailed] = useState(false);
  async function look(): Promise<void> {
    const result = await readPage(id);
    if (result.ok) {
      setPage((shown) => withNewest(shown, result.data));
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
  useReading(id, page.items[0]);
  return { page, failed, look, older, add };
}
