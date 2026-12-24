'use client';

import type { LaunchResponse } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import { isTransient } from '../_client/learner-api';
import { frameOrigin } from '../_practice/messages';
import type { LivePlayable } from './use-course';

export interface OpenedEmbed {
  launchId: string;
  url: string;
  /** False for an address that must not be framed here, such as one of this very site. */
  framed: boolean;
}

export interface Embed {
  opened: OpenedEmbed | null;
  status: 'idle' | 'starting' | 'failed';
  begin: () => Promise<void>;
}

/** Null once the author put something else in its place: the page then draws that. */
function openedBy({ content, launchId }: LaunchResponse): OpenedEmbed | null {
  if (content.kind !== 'link') {
    return null;
  }
  const { url, openIn } = content;
  const framed = openIn === 'frame' && frameOrigin(url, window.location.origin) !== null;
  return { launchId, url, framed };
}

/** The launch happens on the learner's press, and only its answer has the address. */
export function useEmbed({ launch, took, fail }: LivePlayable): Embed {
  const router = useRouter();
  const [opened, setOpened] = useState<OpenedEmbed | null>(null);
  const [status, setStatus] = useState<Embed['status']>('idle');
  const busy = useRef(false);
  const begin = useCallback(async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setStatus('starting');
    const result = await launch();
    busy.current = false;
    if (!result.ok) {
      setStatus(isTransient(result.failure) ? 'failed' : 'idle');
      return isTransient(result.failure) ? undefined : fail(result.failure);
    }
    const next = openedBy(result.data);
    setStatus('idle');
    setOpened(next);
    took(result.data.attempt);
    return next === null ? router.refresh() : undefined;
  }, [launch, took, fail, router]);
  return { opened, status, begin };
}
