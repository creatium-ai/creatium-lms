import type { NotificationGroup } from '@open-lms/contracts';
import { useEffect, useEffectEvent, useState } from 'react';
import { groupsAction } from './audience-actions';
import type { Fields } from './draft';

export function useGroups({ draft, set }: Fields) {
  const pending = draft.pendingGroupId;
  const [items, update] = useState<NotificationGroup[] | null>();
  const loaded = useEffectEvent((rows: NotificationGroup[] | null) => {
    update(rows);
    if (rows && pending) {
      const group = rows.find((item) => item.id === pending);
      set({ group: group ?? null, pendingGroupId: undefined });
    }
  });
  useEffect(() => {
    // After a failed read, only "Try again" reads them once more.
    if (items === null || (items && !pending)) {
      return;
    }
    let live = true;
    void groupsAction()
      .catch(() => null)
      .then((rows) => live && loaded(rows));
    return () => {
      live = false;
    };
  }, [items, pending]);
  function changed(group?: NotificationGroup) {
    update(items?.flatMap((item) => (item.id === draft.group?.id ? (group ?? []) : item)));
    set({ group: group ?? null });
    if (!group) {
      requestAnimationFrame(() => document.getElementById('send-to')?.focus());
    }
  }
  return { items, changed, retry: () => update(undefined) };
}
