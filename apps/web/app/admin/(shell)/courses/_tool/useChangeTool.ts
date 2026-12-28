'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Course } from '../../../../_api/course-shape';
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

/** Sends the chosen tool, and holds what came of it. */
function useSend(courseId: string, onSend: () => void) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal>({});
  const [isDone, setIsDone] = useState(false);
  const send = async (chosen: Opened): Promise<boolean> => {
    setBusy(true);
    onSend();
    const result = await changeToolAction(courseId, chosen).catch((): ChangeToolResult => ({
      kind: 'unreachable',
    }));
    setBusy(false);
    if (result.kind !== 'saved') {
      setRefusal(refusalOf(result));
      return false;
    }
    setIsDone(true);
    router.refresh();
    return true;
  };
  const forget = () => {
    setRefusal({});
    setIsDone(false);
  };
  return { busy, setBusy, refusal, isDone, send, forget };
}

/**
 * Another tool for a course, or another link in the same one, with a question where scores go.
 * `onSend` hears of each change as it is sent: it can be saved without an answer.
 */
export function useChangeTool(course: Course, learners: Learners, onSend: () => void) {
  const now = openedBy(course);
  const [step, setStep] = useState<Step>(null);
  const [chosen, setChosen] = useState(now);
  const { setBusy, send, forget, ...sent } = useSend(course.id, onSend);

  const open = () => {
    forget();
    setChosen(now);
    setStep('form');
  };
  const choose = (toolId: string) => setChosen({ toolId, url: linkFor(toolId, chosen, now) });
  const confirm = async () => setStep((await send(chosen)) ? null : 'form');

  /** Scores stay with the tool that sent them, so only another tool hides them from anybody. */
  const mayHideScores = async () => {
    if (chosen.toolId === now.toolId) {
      return false;
    }
    setBusy(true);
    const enrolled = await Promise.resolve(learners).catch(() => undefined);
    setBusy(false);
    return enrolled !== 0;
  };
  const submit = async () => {
    forget();
    if (!chosen.choiceId && chosen.toolId === now.toolId && chosen.url === now.url) {
      setStep(null);
    } else if (await mayHideScores()) {
      setStep('question');
    } else {
      await confirm();
    }
  };
  const link = (url: string) => setChosen({ toolId: chosen.toolId, url });
  return { ...sent, step, setStep, chosen, setChosen, open, choose, link, submit, confirm };
}

export type ChangingTool = ReturnType<typeof useChangeTool>;
