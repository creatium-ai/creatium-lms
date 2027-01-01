'use client';

import type { Question } from '@open-lms/contracts';
import { Menu, type MenuEntry } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Card } from '../../../_ui/parts';
import { actionsFor, KIND_LABEL, QUESTIONS_COPY as C } from './copy';
import * as S from './styles';

/** What can be asked about a question. */
export type QuestionAsk = 'edit' | 'copy' | 'archive' | 'restore';
export type AskQuestion = (kind: QuestionAsk, question: Question) => void;

interface RowProps {
  question: Question;
  busy: boolean;
  onAsk: AskQuestion;
}

function Row({ question, busy, onAsk }: RowProps): JSX.Element {
  const { text, kind, category, archivedAt } = question;
  const entry = (ask: QuestionAsk): MenuEntry => ({
    id: ask,
    label: C[ask],
    danger: ask === 'archive',
    onSelect: () => onAsk(ask, question),
  });
  return (
    <li>
      <S.Words>
        <h2>{text}</h2>
        <p>{category === null ? KIND_LABEL[kind] : `${KIND_LABEL[kind]}, ${category}`}</p>
      </S.Words>
      <Menu
        label={actionsFor(text)}
        disabled={busy}
        items={[entry('edit'), entry('copy'), entry(archivedAt === null ? 'archive' : 'restore')]}
      />
    </li>
  );
}

export interface QuestionRowsProps {
  questions: readonly Question[];
  busy: boolean;
  onAsk: AskQuestion;
}

/** The questions, one under the other, with what each is and what can be done with it. */
export function QuestionRows({ questions, busy, onAsk }: QuestionRowsProps): JSX.Element {
  return (
    <Card>
      <S.List aria-busy={busy || undefined}>
        {questions.map((question) => (
          <Row key={question.id} {...{ question, busy, onAsk }} />
        ))}
      </S.List>
    </Card>
  );
}
