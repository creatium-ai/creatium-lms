import type { LearnerNotification, LearnerNotifications } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { z } from 'zod';
import { coursePath } from '../../_ui/routes';
import { useUnread } from './Bell';
import { markRead, readMore } from './client';

export type InboxPage = z.infer<typeof LearnerNotifications>;
type Status = { error?: string; message?: string };

function useRequest() {
  const locked = useRef(false);
  const [pending, setPending] = useState(false);
  const [status, say] = useState<Status>({});
  async function run(action: () => Promise<string>, error: string) {
    if (locked.current) {
      return;
    }
    locked.current = true;
    setPending(true);
    say({});
    try {
      const message = await action();
      say(message ? { message } : { error });
    } catch {
      say({ error });
    } finally {
      locked.current = false;
      setPending(false);
    }
  }
  return { pending, status, run };
}

export function useInbox(first: InboxPage) {
  const router = useRouter();
  const inbox = useRef<HTMLDivElement>(null);
  const unread = useUnread();
  const [page, setPage] = useState(first);
  const [firstAdded, setFirstAdded] = useState<string>();
  const { pending, status, run } = useRequest();
  const mark = (item?: LearnerNotification) =>
    run(async () => {
      if (!item?.opened) {
        const result = await markRead(item?.id);
        if (!result.ok) {
          return '';
        }
        const items = page.items.map((row) =>
          !item || item.id === row.id ? { ...row, opened: true } : row,
        );
        setPage({ ...page, items });
        unread.opened(!item);
      }
      if (item?.courseId && inbox.current) {
        router.push(coursePath(item.courseId));
      }
      return item ? 'Marked as read.' : 'All notifications marked as read.';
    }, 'Could not mark as read. Try again.');
  const more = (cursor: string, button: HTMLButtonElement) =>
    run(async () => {
      const result = await readMore(cursor);
      if (!result.ok) {
        return '';
      }
      const { items, nextCursor } = result.data;
      setFirstAdded(document.activeElement === button ? items[0]?.id : undefined);
      setPage({ items: page.items.concat(items), nextCursor });
      return `${items.length} more loaded.`;
    }, 'Could not load more notifications. Try again.');
  const any = unread.count > 0 || page.items.some((item) => !item.opened);
  return { inbox, page, firstAdded, pending, status, any, mark, more };
}
