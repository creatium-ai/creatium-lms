'use client';

import { useRouter } from 'next/navigation';
import { useLayoutEffect, useRef, useState } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import type { Course } from '../../../../_api/course-shape';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { changeToolAction } from '../_actions/actions';
import type { ChangeToolResult } from '../_actions/tool';
import { refusalOf, type Refusal } from './refusal';
import { linkFor } from './tool-link';

/** How many people are enrolled. Undefined when that is not known to this person. */
export type Learners = number | undefined | Promise<number | undefined>;

interface Opened {
  choiceId?: string;
  title?: string;
  toolId: string;
  url: string;
}
const openedBy = ({ content }: Course): Opened =>
  content?.kind === 'lti' ? { toolId: content.toolId, url: content.url } : { toolId: '', url: '' };

type Step = 'form' | 'question' | null;

/**
 * After a change that was saved, or may have been, the page still shows the tool of before. Until
 * the course was read again nobody here knows what it opens: a read that finds no LMS brings none.
 */
function useKnown(course: Course) {
  const router = useRouter();
  // A read that arrived while saving cannot confirm what the course opens after the save.
  const latest = useRef(course);
  useLayoutEffect(() => {
    latest.current = course;
  }, [course]);
  const [before, setBefore] = useState<Course | null>(null);
  const publishedSince = useRef(false);
  const isKnown = course !== before;
  return {
    isKnown,
    doubt: () => setBefore(latest.current),
    publishedSince,
    readAgain: () => {
      if (!isKnown || publishedSince.current) {
        publishedSince.current = false;
        refreshAfterChange(router);
      }
    },
  };
}

/** Sends the chosen tool, and holds what came of it. */
function useSend(course: Course, seen: Course, onSend: () => void) {
  const router = useRouter();
  const { doubt, publishedSince, ...known } = useKnown(course);
  const leaveStale = useFreshAfterLeaving();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal>({});
  const [isDone, setIsDone] = useState(false);
  const send = async (chosen: Opened): Promise<boolean> => {
    setBusy(true);
    onSend();
    const change = { ...chosen, was: openedBy(seen), wasPublished: seen.published };
    const result = await changeToolAction(course.id, change).catch((): ChangeToolResult => ({
      kind: 'unreachable',
    }));
    setBusy(false);
    // Something on the way can answer for the API after the change was made: that reads as failed.
    if (result.kind === 'unreachable' || result.kind === 'failed') {
      doubt();
      leaveStale();
    } else if (result.kind === 'published_meanwhile') {
      // The edit was refused. Refresh on close without treating it as an uncertain tool switch.
      publishedSince.current = true;
    }
    if (result.kind !== 'saved') {
      setRefusal(refusalOf(result));
      return false;
    }
    doubt();
    setIsDone(true);
    refreshAfterChange(router);
    return true;
  };
  const forget = () => {
    setRefusal({});
    setIsDone(false);
  };
  return { ...known, busy, setBusy, refusal, isDone, send, forget };
}

const anyoneIn = async (learners: Learners): Promise<boolean> =>
  (await Promise.resolve(learners).catch(() => undefined)) !== 0;

/**
 * Another tool for a course, or another link in the same one, with a question where scores go.
 * `onSend` hears of each change as it is sent: it can be saved without an answer.
 */
export function useChangeTool(course: Course, learners: Learners, onSend: () => void) {
  // Keep the link and publication state the author reviewed, even across a refresh.
  const [seen, setSeen] = useState(course);
  const now = openedBy(seen);
  const [step, setStep] = useState<Step>(null);
  const [chosen, setChosen] = useState(now);
  const { isKnown, readAgain, setBusy, send, forget, ...sent } = useSend(course, seen, onSend);

  const open = () => {
    forget();
    setSeen(course);
    setChosen(openedBy(course));
    setStep('form');
  };
  // Read before that, the page could lose what was typed.
  const close = () => {
    setStep(null);
    readAgain();
  };
  const choose = (toolId: string) => setChosen({ toolId, url: linkFor(toolId, chosen, now) });
  const confirm = async () => setStep((await send(chosen)) ? null : 'form');

  /** Scores stay with the tool that sent them, so only another tool hides them from anybody. */
  const mayHideScores = async () => {
    if (isKnown && chosen.toolId === now.toolId) {
      return false;
    }
    setBusy(true);
    const isAsked = await anyoneIn(learners);
    setBusy(false);
    return isAsked;
  };
  const submit = async () => {
    forget();
    if (isKnown && !chosen.choiceId && chosen.toolId === now.toolId && chosen.url === now.url) {
      setStep(null);
    } else if (await mayHideScores()) {
      setStep('question');
    } else {
      await confirm();
    }
  };
  const link = (url: string) => setChosen({ toolId: chosen.toolId, url });
  return { ...sent, step, setStep, chosen, setChosen, open, close, choose, link, submit, confirm };
}

export type ChangingTool = ReturnType<typeof useChangeTool>;
