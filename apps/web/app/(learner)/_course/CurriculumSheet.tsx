'use client';

import { ChevronDownIcon } from '@open-lms/maker-ui';
import { useId, useRef, useState, type JSX, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLessonParts } from './look';
import { Head, Lessons, More, Sheet } from './Curriculum.styles';
import { Ring } from './Ring';
import { useCurrentInView } from './use-current-in-view';

const RING = 44;

interface CurriculumSheetProps {
  /** How far all of it is, 0 to 1. */
  value: number;
  /** The same in words. */
  progress: string;
  children: ReactNode;
}

/** The sheet beside the player: how far the course is, then what is in it. A phone opens it by its heading. */
export function CurriculumSheet({ value, progress, children }: CurriculumSheetProps): JSX.Element {
  const sheet = useRef<HTMLElement>(null);
  const lessons = useRef<HTMLDivElement>(null);
  const title = useId();
  const list = useId();
  const [open, setOpen] = useState(false);
  const parts = useLessonParts();
  useCurrentInView(parts.sheet ? lessons : sheet, parts.sheet ? open : undefined);
  const panel = (
    <Sheet ref={sheet} aria-labelledby={title} data-curriculum>
      <Head>
        <div>
          <h2 id={title}>Curriculum</h2>
          <p>{progress}</p>
        </div>
        <Ring value={value} size={RING} />
        <More
          type="button"
          aria-label="All lessons"
          aria-expanded={open}
          aria-controls={list}
          onClick={() => setOpen(!open)}
        >
          {parts.listIcon ?? <ChevronDownIcon />}
        </More>
      </Head>
      <Lessons ref={lessons} id={list} data-open={open}>
        {children}
      </Lessons>
    </Sheet>
  );
  return parts.sheet ? createPortal(panel, parts.sheet) : panel;
}
