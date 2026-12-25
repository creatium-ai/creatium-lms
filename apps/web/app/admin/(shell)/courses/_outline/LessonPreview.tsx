'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useState, useSyncExternalStore, type JSX } from 'react';
import { ContentFrame } from '../../../../_ui/ContentFrame';
import { frameAddress, tabAddress } from '../../../../_ui/embed-address';
import { FRAME_PLAYS, frameOrigin } from '../../../../_ui/frame-policy';
import { ItemLink } from './outline-styles';

const never = () => () => undefined;

function canPreview(url: string, origin: string): boolean {
  if (!origin || !frameOrigin(url, origin)) {
    return false;
  }
  const address = new URL(url);
  return (
    address.protocol === 'https:' &&
    !address.username &&
    !address.password &&
    address.hostname !== new URL(origin).hostname
  );
}

interface LessonPreviewProps {
  url: string;
  name: string;
  wide: boolean;
}

function useOrigin(): string {
  return useSyncExternalStore(
    never,
    () => window.location.origin,
    () => '',
  );
}

/** Cross-host only. Let the player use its own storage without delegating recording. */
export function LessonPreview({ name, url, wide }: LessonPreviewProps): JSX.Element | null {
  const origin = useOrigin();
  const [open, setOpen] = useState(false);
  if (!canPreview(url, origin)) {
    return null;
  }
  return (
    <div>
      <Button
        type="button"
        size="sm"
        variant="tertiary"
        edge="start"
        aria-label={`Preview ${name}`}
        onClick={() => setOpen(true)}
      >
        Preview
      </Button>
      {open ? (
        <Dialog open size="xl" title={name} onClose={() => setOpen(false)}>
          <ContentFrame
            data-preview=""
            title={name}
            src={frameAddress(url)}
            data-wide={wide ? '' : undefined}
            allow={FRAME_PLAYS}
            sandbox="allow-scripts allow-same-origin"
            referrerPolicy="origin"
            allowFullScreen
          />
          <ItemLink href={tabAddress(url)} target="_blank" rel="noopener noreferrer">
            Open in a new tab
          </ItemLink>
        </Dialog>
      ) : null}
    </div>
  );
}
