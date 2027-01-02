'use client';

import type { MyGlossary } from '@open-lms/contracts';
import { Button, Dialog } from '@open-lms/maker-ui';
import { useId, useRef, useState, type JSX } from 'react';
import { Head, Root } from '../_ui/under-course';
import { countOf, GLOSSARY_COPY as C } from './copy';
import styles from './glossary.module.css';
import { SuggestTerm } from './SuggestTerm';
import { TermList } from './TermList';

export interface GlossaryCardProps {
  courseId: string;
  glossary: MyGlossary;
}

/** With nothing accepted, people still see what they sent and nobody has decided on. */
const hasAny = ({ terms, mine, suggestions }: MyGlossary): boolean =>
  suggestions || terms.length > 0 || mine.some(({ declined }) => !declined);

/** What the words of the course mean. It is there once there is something to read or to suggest. */
export function GlossaryCard({ courseId, glossary }: GlossaryCardProps): JSX.Element | null {
  const title = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [now, setNow] = useState(glossary);
  const [view, setView] = useState<'list' | 'suggest' | null>(null);
  if (!hasAny(now)) {
    return null;
  }
  const sent = (next: MyGlossary): void => {
    setNow(next);
    setView('list');
  };
  return (
    <Root aria-labelledby={title} data-glossary>
      <Head>
        <h2 id={title}>{C.title}</h2>
        <p className={styles.count}>{countOf(now.terms.length)}</p>
        <Button ref={button} variant="secondary" onClick={() => setView('list')}>
          {C.open}
        </Button>
      </Head>
      <Dialog
        open={view !== null}
        onClose={() => setView(null)}
        title={view === 'suggest' ? C.suggest : C.title}
        size="form"
        returnFocus={button}
      >
        {view === 'suggest' ? (
          <SuggestTerm courseId={courseId} sent={sent} back={() => setView('list')} />
        ) : (
          <TermList glossary={now} suggest={() => setView('suggest')} />
        )}
      </Dialog>
    </Root>
  );
}
