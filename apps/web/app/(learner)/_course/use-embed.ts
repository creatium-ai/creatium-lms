'use client';

import { canRecord, type LaunchResponse } from '@open-lms/contracts';
import { useCallback, useRef, useState } from 'react';
import { isTransient } from '../_client/learner-api';
import { frameOrigin } from '../../_ui/frame-policy';
import type { LivePlayable } from './use-course';

export interface OpenedEmbed {
  launchId: string;
  url: string;
  /** False for an address that must not be framed here, such as one of this very site. */
  framed: boolean;
  /** It may use the microphone, the camera and the screen: its author said so of this very lesson. */
  mayRecord: boolean;
}

export interface Embed {
  opened: OpenedEmbed | null;
  /** `ours`: an address of this very site, which is never framed. */
  status: 'idle' | 'starting' | 'failed' | 'ours';
  begin: () => Promise<void>;
}

/** Null for an answer that is no link, which a launch for a frame never gets. */
function openedBy({ content, launchId }: LaunchResponse): OpenedEmbed | null {
  if (content.kind !== 'link') {
    return null;
  }
  const { url } = content;
  const framed = content.openIn === 'frame' && frameOrigin(url, window.location.origin) !== null;
  return { launchId, url, framed, mayRecord: content.mayRecord === true && canRecord(content) };
}

/** The launch happens on the learner's press, and only its answer has the address. */
export function useEmbed(live: LivePlayable): Embed {
  const { launch, took, fail, refresh } = live;
  const { linkHost } = live.course.course;
  const [opened, setOpened] = useState<OpenedEmbed | null>(null);
  const [status, setStatus] = useState<Embed['status']>('idle');
  const busy = useRef(false);
  const begin = useCallback(async () => {
    if (busy.current) {
      return;
    }
    // Before the launch, which can complete it: nothing would open.
    if (linkHost === window.location.hostname) {
      setStatus('ours');
      return;
    }
    busy.current = true;
    setStatus('starting');
    const result = await launch('frame');
    if (result.ok) {
      setOpened(openedBy(result.data));
      took(result.data.attempt);
    } else if (result.failure.code === 'conflict') {
      // Its author changed it, and nothing was started: the page draws what is there now.
      await refresh();
    } else if (!isTransient(result.failure)) {
      fail(result.failure);
    }
    busy.current = false;
    setStatus(result.ok ? 'idle' : 'failed');
  }, [launch, linkHost, took, fail, refresh]);
  return { opened, status, begin };
}
