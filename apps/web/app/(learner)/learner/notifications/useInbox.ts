import type { LearnerNotification, LearnerNotifications } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { useFreshAfterLeaving } from '../../../_ui/useFreshAfterLeaving';
import { conversationPath, coursePath, postPath } from '../../_ui/routes';
import { useUnread } from './Bell';
import { markRead, readMore } from './client';

export type InboxPage = z.infer<typeof LearnerNotifications>;
/** Where a notification leads, and the words for it. Null for one that is only to read. */
export function leadsTo({ conversationId, communityPostId, courseId }: LearnerNotification) {
  if (conversationId) {
    return { path: conversationPath(conversationId), label: 'Open message' };
  }
  if (communityPostId) {
    return { path: postPath(communityPostId), label: 'Open post' };
  }
  return courseId ? { path: coursePath(courseId), label: 'Open course' } : null;
}

type Status = { error?: string; message?: string };

function useRequest(first: InboxPage) {
  const active = useRef<symbol | null>(null);
  const [page, setPage] = useState(first);
  const [firstAdded, setFirstAdded] = useState<string>();
  const [pending, setPending] = useState(false);
  const [status, say] = useState<Status>({});
  useLayoutEffect(() => {
    setPage(first);
    setFirstAdded(undefined);
    setPending(false);
    say({});
    return () => {
      active.current = null;
    };
  }, [first]);
  async function run(
    action: (current: () => boolean) => Promise<string | null | undefined>,
    error: string,
  ) {
    if (active.current) {
      return;
    }
    const token = Symbol();
    active.current = token;
    const current = () => active.current === token;
    setPending(true);
    say({});
    const message = await action(current).catch(() => undefined);
    if (current()) {
      active.current = null;
      setPending(false);
      // A refresh will present its own state.
      if (message !== null) {
        say(message ? { message } : { error });
      }
    }
  }
  return { page, setPage, firstAdded, setFirstAdded, pending, status, run };
}

const asRead = (items: LearnerNotification[], one?: LearnerNotification) =>
  items.map((row) => (!one || one.id === row.id ? { ...row, opened: true } : row));

function useAnyUnread(page: InboxPage, count: number | null) {
  const router = useRouter();
  const requested = useRef(false);
  const visible = page.items.filter((item) => !item.opened).length;
  const complete = page.nextCursor === null && count !== null;
  const mismatch = complete && count !== visible;
  useEffect(() => {
    if (mismatch && !requested.current) {
      requested.current = true;
      router.refresh();
    } else if (complete && !mismatch) {
      requested.current = false;
    }
  }, [complete, mismatch, router]);
  return !mismatch && (visible > 0 || !!count);
}

function useMore({ page, setPage, setFirstAdded, run }: ReturnType<typeof useRequest>) {
  const router = useRouter();
  return (cursor: string, button: HTMLButtonElement) =>
    run(async (current) => {
      const result = await readMore(cursor);
      if (!current()) {
        return;
      }
      if (!result.ok) {
        if (result.failure.code === 'deactivated') {
          router.refresh();
          return null;
        }
        return;
      }
      const { items, nextCursor } = result.data;
      setFirstAdded(document.activeElement === button ? items[0]?.id : undefined);
      setPage({ items: page.items.concat(items), nextCursor });
      return `${items.length} more loaded.`;
    }, 'Could not load more notifications. Try again.');
}

export function useInbox(first: InboxPage) {
  const router = useRouter();
  const unread = useUnread();
  const markStale = useFreshAfterLeaving();
  const request = useRequest(first);
  const { page, setPage, firstAdded, pending, status, run } = request;
  const more = useMore(request);
  const mark = (item?: LearnerNotification, onRead?: () => void) =>
    run(async (current) => {
      if (!item?.opened) {
        const result = await markRead(item?.id);
        if (!result.ok) {
          return;
        }
        markStale();
        if (!current()) {
          return;
        }
        setPage({ ...page, items: asRead(page.items, item) });
        unread.opened(!item);
        onRead?.();
      }
      const place = item && leadsTo(item);
      if (place) {
        router.push(place.path);
      }
      return item ? 'Marked as read.' : 'All notifications marked as read.';
    }, 'Could not mark as read. Try again.');
  const any = useAnyUnread(page, unread.count);
  return { page, firstAdded, pending, status, any, mark, more };
}
