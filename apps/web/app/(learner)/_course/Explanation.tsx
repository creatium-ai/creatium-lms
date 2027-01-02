'use client';

import { styled } from '@mui/material/styles';
import { Button, Notice } from '@open-lms/maker-ui';
import { useId, useRef, useState, type JSX } from 'react';
import type { ClientFailure } from '../_client/learner-api';
import { useCalls } from './calls';
import { keep, kept, type Explained } from './explained';

const COPY = {
  explain: 'Explain this lesson',
  writing: 'Writing',
  show: 'Show the explanation',
  hide: 'Hide the explanation',
  title: 'In short',
  note: 'Written by AI, so it can be wrong. The lesson itself is what counts.',
  wait: 'That was a lot at once. Try again in a few minutes.',
  off: 'This is not available right now.',
  failed: 'That did not work. Try again.',
} as const;

const Place = styled('div')(({ theme }) => ({
  display: 'grid',
  justifyItems: 'start',
  gap: theme.maker.space.sm,
  marginBlockEnd: theme.maker.space.lg,
  '@media print': { display: 'none' },
}));

const Words = styled('div')(({ theme }) => ({
  ...theme.typography.body,
  boxSizing: 'border-box',
  width: '100%',
  padding: theme.maker.space.md,
  border: `1px solid ${theme.maker.border.default}`,
  borderRadius: theme.maker.corner.container,
  color: theme.maker.text.primary,
  overflowWrap: 'anywhere',
  '& h2': { ...theme.typography.label, margin: 0 },
  '& p': { marginBlock: `${theme.maker.space.xs}px 0` },
  '& p:last-child': { ...theme.typography.bodySm, color: theme.maker.text.secondary },
}));

function wordsFor({ code }: ClientFailure): string {
  if (code === 'too_many_requests') {
    return COPY.wait;
  }
  return code === 'conflict' || code === 'not_found' ? COPY.off : COPY.failed;
}

function useExplanation(lesson: Explained) {
  const { explainPage } = useCalls();
  const [paragraphs, setParagraphs] = useState(() => kept(lesson));
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(paragraphs === undefined);
  const asked = useRef(false);
  const ask = async (): Promise<void> => {
    if (!explainPage || asked.current) {
      return;
    }
    asked.current = true;
    setBusy(true);
    setProblem(undefined);
    const result = await explainPage(lesson.at);
    asked.current = false;
    setBusy(false);
    if (result.ok) {
      keep(lesson, result.data.paragraphs);
      setParagraphs(result.data.paragraphs);
      setOpen(true);
    } else {
      setProblem(wordsFor(result.failure));
    }
  };
  // It is asked for once: after that the button only hides and shows it.
  const press = (): void => (paragraphs ? setOpen((before) => !before) : void ask());
  return { isOffered: explainPage !== undefined, paragraphs, problem, busy, open, press };
}

function InShort({ id, paragraphs }: { id: string; paragraphs: readonly string[] }): JSX.Element {
  return (
    <Words id={id}>
      <h2>{COPY.title}</h2>
      {paragraphs.map((text, index) => (
        <p key={index}>{text}</p>
      ))}
      <p>{COPY.note}</p>
    </Words>
  );
}

/** A written lesson in short, above its words, for whoever asks for it. */
export function Explanation(lesson: Explained): JSX.Element | null {
  const id = useId();
  const { isOffered, paragraphs, problem, busy, open, press } = useExplanation(lesson);
  if (!isOffered) {
    return null;
  }
  const isShown = paragraphs !== undefined && open;
  const shownLabel = open ? COPY.hide : COPY.show;
  return (
    <Place>
      <Button
        size="sm"
        variant="secondary"
        loading={busy}
        busyLabel={COPY.writing}
        aria-expanded={paragraphs ? open : undefined}
        aria-controls={isShown ? id : undefined}
        onClick={press}
      >
        {paragraphs ? shownLabel : COPY.explain}
      </Button>
      {problem ? (
        <Notice tone="warning" role="alert">
          {problem}
        </Notice>
      ) : null}
      {/* There from the start, so that a screen reader says what comes into it. */}
      <div aria-live="polite" style={{ width: '100%' }}>
        {isShown ? <InShort id={id} paragraphs={paragraphs} /> : null}
      </div>
    </Place>
  );
}
