'use client';

import { canEnd, isEnding, type Chapter } from '@open-lms/contracts';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import { PageBody } from '../../_page/PageBody';
import { Heading, Ways } from './book-styles';
import { useChapterAddress } from './use-chapter-address';

export interface BranchingPageProps {
  chapters: Chapter[];
  pictureAt: (id: string) => string;
  /** A way to say it was read, for where it cannot be seen that the end was reached. */
  children: ReactNode;
  /** The reader came to an ending by their choices. */
  onEnd?: () => void;
}

/** Where the reader came from. Back and forward in the browser change only the address. */
function useTrail(chapters: Chapter[]) {
  const { current, heading, open } = useChapterAddress(chapters);
  const [trail, setTrail] = useState<readonly string[]>([]);
  const here = trail.lastIndexOf(current.id);
  const before = here < 0 ? trail : trail.slice(0, here);
  const last = before.at(-1);
  const go = (to: string) => {
    setTrail([...before, current.id]);
    open(to);
  };
  const back = () => {
    setTrail(before.slice(0, -1));
    open(last!);
  };
  const restart = () => {
    setTrail([]);
    open(chapters[0]!.id);
  };
  return { current, heading, go, restart, back: last === undefined ? null : back };
}

/** Once for each ending. One that an address opened was not reached by reading. */
function useEnding(id: string | null, onEnd?: () => void) {
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (id !== null && onEnd && told.current !== id) {
      told.current = id;
      onEnd();
    }
  }, [id, onEnd]);
}

/** A page where the reader chooses what comes next. */
export function BranchingPage(props: BranchingPageProps): JSX.Element {
  const { chapters, pictureAt, children, onEnd } = props;
  const { current, heading, go, back, restart } = useTrail(chapters);
  const isEnd = isEnding(current);
  useEnding(isEnd && back ? current.id : null, onEnd);
  return (
    <>
      <Heading ref={heading} tabIndex={-1}>
        {current.title}
      </Heading>
      <PageBody
        key={current.id}
        doc={{ type: 'doc', content: current.content }}
        pictureAt={pictureAt}
      />
      <Ways aria-label="Choose what comes next">
        {current.choices?.map(({ label, to }, place) => (
          <button type="button" key={place} onClick={() => go(to)}>
            {label}
          </button>
        ))}
        {back && (
          <button type="button" data-soft="" onClick={back}>
            Back
          </button>
        )}
        {current !== chapters[0] && (
          <button type="button" data-soft="" onClick={restart}>
            Start again
          </button>
        )}
      </Ways>
      {(isEnd || !canEnd(chapters, current.id)) && children}
    </>
  );
}
