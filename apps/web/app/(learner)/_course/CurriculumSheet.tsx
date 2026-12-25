'use client';

import { useRef, type JSX, type ReactNode } from 'react';
import { Head, Lessons, Sheet } from './Curriculum.styles';
import { ListRoom } from './Outline.styles';
import { Ring } from './Ring';
import { useCurrentInView } from './use-current-in-view';

interface CurriculumSheetProps {
  /** The course. */
  title: string;
  /** How far all of it is, 0 to 1. */
  value: number;
  /** The same as a whole number. */
  percent: number;
  /** The same in words. */
  progress: ReactNode;
  children: ReactNode;
}

/** The sheet beside the player: how far the course is, then what is in it. A phone has it below. */
export function CurriculumSheet(props: CurriculumSheetProps): JSX.Element {
  const { title, value, percent, progress, children } = props;
  const sheet = useRef<HTMLElement>(null);
  useCurrentInView(sheet);
  return (
    <ListRoom>
      <Sheet ref={sheet} aria-label="Curriculum">
        <Head>
          <div>
            <h2>{title}</h2>
            <p>{progress}</p>
          </div>
          <Ring value={value} percent={percent} />
        </Head>
        <Lessons>{children}</Lessons>
      </Sheet>
    </ListRoom>
  );
}
