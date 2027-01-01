'use client';

import type { Question } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { unlessOld } from '../../../../_update/old-page';
import { useFocusKept } from '../../../_ui/useFocusKept';
import type { SectionMessage } from '../_course/section-parts';
import { archiveQuestionAction, type QuestionOutcome } from './actions';
import { SAID } from './copy';
import type { QuestionsView } from './load';
import { QUESTIONS_LIST_ID } from './question-state';
import type { AskQuestion } from './QuestionRows';
import { wrongText, type Opened } from './useQuestionForm';

const list = (): HTMLElement | null => document.getElementById(QUESTIONS_LIST_ID);

/** Archives a question, or offers it again, one at a time. */
function useArchiving(setSaid: (said: SectionMessage | null) => void, rowMayLeave: () => void) {
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);
  const setArchived = async ({ id }: Question, archived: boolean): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setSaving(true);
    setSaid(null);
    const sent = archiveQuestionAction(id, archived);
    const outcome = await unlessOld<QuestionOutcome>(sent, { kind: 'unreachable' });
    sending.current = false;
    setSaving(false);
    if (outcome?.kind === 'done') {
      rowMayLeave();
      setSaid({ ok: true, text: archived ? SAID.archived : SAID.restored });
    } else if (outcome !== null) {
      setSaid({ ok: false, text: wrongText(outcome) });
    }
  };
  return { saving, setArchived };
}

/** What is open over the list, what was said last, and archiving one question at a time. */
export function useQuestionChanges(view: QuestionsView) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [said, setSaid] = useState<SectionMessage | null>(null);
  const rowMayLeave = useFocusKept({ shown: view, asking: opened !== null, list });
  const open = (next: Opened): void => {
    setSaid(null);
    setOpened(next);
  };
  const { saving, setArchived } = useArchiving(setSaid, rowMayLeave);
  const ask: AskQuestion = (kind, question) => {
    if (kind === 'edit' || kind === 'copy') {
      open({ kind, question });
    } else {
      void setArchived(question, kind === 'archive');
    }
  };
  const saved = (text: string): void => {
    rowMayLeave();
    setOpened(null);
    setSaid({ ok: true, text });
  };
  return { opened, open, close: () => setOpened(null), said, saving, ask, saved };
}
