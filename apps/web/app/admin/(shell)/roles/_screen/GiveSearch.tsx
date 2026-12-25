'use client';

import { Button } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { TouchSized } from '../../../_list/TouchSized';
import type { Viewer } from '../../people/_person/rules';
import * as C from '../_copy/screen';
import { GiveRole } from './GiveRole';
import { GIVE } from './panel-styles';
import type { Announcement } from './useAnnouncement';
import type { Giving } from './useGiving';

/** Opens the search for who gets the role, and closes it again. */
export const GiveButton = ({ giving }: { giving: Giving }): JSX.Element => (
  <div {...{ [GIVE]: '' }}>
    <TouchSized>
      {(touch) => (
        <Button
          variant="secondary"
          size={touch ? 'lg' : 'md'}
          aria-expanded={giving.open}
          aria-controls={giving.id}
          onClick={() => giving.setOpen(!giving.open)}
        >
          {C.GIVE_THIS}
        </Button>
      )}
    </TouchSized>
  </div>
);

export interface GiveSearchProps {
  giving: Giving;
  viewer: Viewer;
  news: Announcement;
}

/** The search for who gets the role: takes the focus when it opens, and closes once it is given. */
export function GiveSearch({ giving, viewer, news }: GiveSearchProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const { open, role, id } = giving;
  useEffect(() => {
    if (open) {
      box.current?.querySelector('button')?.focus();
    }
  }, [open]);
  return (
    <div ref={box} id={id} hidden={!open}>
      {open && role ? (
        <GiveRole
          role={role}
          viewer={viewer}
          changes={news.changes}
          onDone={(message, leftToDo) => {
            giving.setOpen(false);
            news.say(message, leftToDo);
          }}
        />
      ) : null}
    </div>
  );
}
