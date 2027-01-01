'use client';

import type { CourseEntry } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { EntryValue } from '../../../../_ui/EntryValue';
import { ENTRIES_COPY as C, writerOf } from './copy';
import * as S from './styles';

const Answers = ({ answers }: Pick<CourseEntry, 'answers'>): JSX.Element => (
  <S.Answers>
    {answers.map((answer) => (
      <div key={answer.fieldId}>
        <dt>{answer.label}</dt>
        <dd>
          <EntryValue answer={answer} />
        </dd>
      </div>
    ))}
  </S.Answers>
);

export interface EntryRowProps {
  entry: CourseEntry;
  /** False for someone who only reads the entries. */
  canChange: boolean;
  /** The entry that is being approved now, if any. */
  approving: string | null;
  onApprove: (entry: CourseEntry) => void;
  onRemove: (entry: CourseEntry) => void;
}

function Buttons({ entry, approving, onApprove, onRemove }: EntryRowProps): JSX.Element {
  const writer = writerOf(entry);
  return (
    <S.Buttons>
      {entry.waiting ? (
        <Button
          size="sm"
          aria-label={`${C.approve}: ${writer}`}
          loading={approving === entry.id}
          busyLabel={C.approving}
          disabled={approving !== null}
          onClick={() => onApprove(entry)}
        >
          {C.approve}
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="secondary"
        aria-label={`${C.remove}: ${writer}`}
        disabled={approving !== null}
        onClick={() => onRemove(entry)}
      >
        {C.remove}
      </Button>
    </S.Buttons>
  );
}

/** One entry with who wrote it, and what can be done with it. */
export function EntryRow(props: EntryRowProps): JSX.Element {
  const { entry, canChange } = props;
  return (
    <S.Entry>
      <S.Who>
        {writerOf(entry)}
        <span>
          {entry.lesson.title}, <LocalDate iso={entry.addedAt} dayFirst />
        </span>
        {entry.onlyAuthors ? <span>{C.private}</span> : null}
      </S.Who>
      <Answers answers={entry.answers} />
      {canChange ? <Buttons {...props} /> : null}
    </S.Entry>
  );
}
