import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { refreshAfterChange } from '../../../_update/old-page';
import { closeBadgePage, openBadgePage } from '../../_client/badge-page';
import { PAGE_COPY as COPY, whyNotChanged } from './badge-page-copy';

interface Shown {
  /** The secret part of the address. Null: no public page. */
  pageKey: string | null;
  /** What a screen reader hears. */
  said: string;
  problem: string | null;
}

export interface BadgePageState extends Shown {
  busy: boolean;
  tell: (problem: string | null) => void;
  turnOn: () => Promise<void>;
  turnOff: () => Promise<void>;
}

async function openIt(id: string): Promise<Partial<Shown>> {
  const page = await openBadgePage(id);
  return page.ok
    ? { pageKey: page.data.pageKey, said: COPY.on }
    : { problem: whyNotChanged(page.failure) };
}

async function closeIt(id: string): Promise<Partial<Shown>> {
  const page = await closeBadgePage(id);
  return page.ok ? { pageKey: null, said: COPY.off } : { problem: whyNotChanged(page.failure) };
}

/** Whether one badge of the person has a public page, and the two ways to change that. */
export function useBadgePage(id: string, first: string | null): BadgePageState {
  const router = useRouter();
  const [shown, setShown] = useState<Shown>({ pageKey: first, said: '', problem: null });
  const [busy, setBusy] = useState(false);
  // A second press may come before the first is drawn.
  const running = useRef(false);

  async function change(step: (id: string) => Promise<Partial<Shown>>): Promise<void> {
    if (running.current) {
      return;
    }
    running.current = true;
    setBusy(true);
    const news = await step(id);
    setShown((now) => ({ ...now, said: '', problem: null, ...news }));
    setBusy(false);
    running.current = false;
    // The browser keeps pages it has shown, and this one would still say what was before.
    refreshAfterChange(router);
  }

  return {
    ...shown,
    busy,
    tell: (problem) => setShown((now) => ({ ...now, said: '', problem })),
    turnOn: () => change(openIt),
    turnOff: () => change(closeIt),
  };
}
