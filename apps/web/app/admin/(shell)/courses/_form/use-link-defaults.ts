import { ContentUrl, type LibraryKind } from '@open-lms/contracts';
import { useState } from 'react';
import { playsInFrame } from '../../../../_ui/embed-address';
import type { LinkValues } from './link-shown';

type Typed = LinkValues & { kind: LibraryKind; url: string };

/** What the author chose for a link, which no address changes. */
type Chosen = Readonly<Record<'activity' | 'openIn', boolean>>;

/** Whether an address is a video that a course page of this LMS can play. */
function isVideo(typed: string): boolean {
  const url = ContentUrl.safeParse(typed.trim()).data;
  return (
    url !== undefined &&
    url.startsWith('https:') &&
    new URL(url).hostname !== window.location.hostname &&
    playsInFrame(url)
  );
}

function withDefaults<T extends Typed>(values: T, chosen: Chosen): T {
  if (values.kind !== 'link' || !isVideo(values.url)) {
    return values;
  }
  const activity = chosen.activity || values.activity !== 'page' ? values.activity : 'video';
  const openIn = chosen.openIn || activity !== 'video' ? values.openIn : 'frame';
  return { ...values, activity, openIn };
}

/**
 * Until the author chooses, a new link to a video that plays in a frame is a video, and plays on
 * the course page. A saved link stays what it is.
 */
export function useLinkDefaults(isNew: boolean) {
  const start: Chosen = { activity: !isNew, openIn: !isNew };
  const [chosen, setChosen] = useState(start);
  return {
    shown: <T extends Typed>(values: T): T => withDefaults(values, chosen),
    note: ({ activity, openIn }: Partial<LinkValues>) =>
      setChosen((now) => ({
        activity: now.activity || activity !== undefined,
        openIn: now.openIn || openIn !== undefined,
      })),
    startAgain: () => setChosen(start),
  };
}
