'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type JSX, type RefObject } from 'react';
import { refreshAfterChange, unlessOld } from '../../../../_update/old-page';
import * as Choice from '../../people/_choose/styles';
import { useHeight } from '../../people/_choose/useHeight';
import { changeBulkDueAction } from '../_actions/actions';
import type { DatesResult, DueAnswer } from '../_actions/dates';
import { DueField } from '../_due/DueField';
import { DUE_COPY, dueText } from '../_due/due-copy';
import { dueOf, NO_DUE } from '../_due/model';
import * as S from '../_enrol/styles';
import { datesFailed } from './dates-copy';
import { LearnersList, type LearnersListProps } from './LearnersList';
import { useDateSelection, type Eligible } from './useDateSelection';

const CHANGE = 'Change due dates';

interface BulkProps extends Omit<LearnersListProps, 'selection'> {
  /** Only someone who can manage enrollments can change dates. */
  courseId?: string;
  listRef: RefObject<HTMLDivElement | null>;
}

function reason(result: DatesResult): string | null {
  if (result.kind === 'done') {
    return null;
  }
  if (result.kind === 'moved') {
    return 'Someone else changed this due date. Their date was kept.';
  }
  return datesFailed(result);
}

function ResultGroup({
  title,
  rows,
}: {
  title: string;
  rows: { userId: string; name: string; problem: string | null }[];
}): JSX.Element | null {
  if (!rows.length) {
    return null;
  }
  return (
    <>
      <S.Summary>{title}</S.Summary>
      <S.Reasons aria-label={title}>
        {rows.map(({ userId, name, problem }) => (
          <li key={userId}>
            {name}
            {problem ? <S.Text>{problem}</S.Text> : null}
          </li>
        ))}
      </S.Reasons>
    </>
  );
}

function Results({ people, answers }: { people: Eligible[]; answers: DueAnswer[] }): JSX.Element {
  const summary = useRef<HTMLParagraphElement>(null);
  useEffect(() => summary.current?.focus(), []);
  const byId = new Map(answers.map(({ userId, result }) => [userId, result]));
  const rows = people.map(({ userId, name }) => ({
    userId,
    name,
    problem: reason(byId.get(userId) ?? { kind: 'unreachable' }),
  }));
  const saved = rows.filter((row) => !row.problem);
  const other = rows.filter((row) => row.problem);
  return (
    <S.Stack>
      <S.Summary ref={summary} tabIndex={-1}>
        {saved.length} of {rows.length} saved
      </S.Summary>
      <ResultGroup title="Needs attention" rows={other} />
      <ResultGroup title="Saved" rows={saved} />
    </S.Stack>
  );
}

interface EditorProps extends Pick<BulkProps, 'listRef'> {
  courseId: string;
  people: Eligible[];
  onClose: (finished: boolean) => void;
}

function useEditor({ courseId, people, onClose }: EditorProps) {
  const [draft, change] = useState({ ...NO_DUE, on: true });
  const [wrong, setWrong] = useState(false);
  const [saving, setSaving] = useState(false);
  const [answers, setAnswers] = useState<DueAnswer[] | null>(null);
  const close = () => onClose(answers !== null);
  const save = async () => {
    const due = dueOf(draft);
    if (!due) {
      setWrong(true);
      return;
    }
    setSaving(true);
    const input = {
      courseId,
      due,
      people: people.map(({ userId, own }) => ({ userId, dueWas: own.due })),
    };
    setAnswers(await unlessOld(changeBulkDueAction(input), []));
    setSaving(false);
  };
  return { draft, change, wrong, saving, answers, close, save };
}

function Review({ people }: Pick<EditorProps, 'people'>): JSX.Element {
  return (
    <>
      <S.Summary>{people.length} selected</S.Summary>
      <S.Reasons>
        {people.map(({ userId, name, own }) => (
          <li key={userId}>
            {name} <S.Text>{dueText(own.due) ?? 'No due date'}</S.Text>
            {own.note ? <S.Text>{own.note}</S.Text> : null}
          </li>
        ))}
      </S.Reasons>
    </>
  );
}

function Editor(props: EditorProps): JSX.Element {
  const { people } = props;
  const { draft, change, wrong, saving, answers, close, save } = useEditor(props);
  const actions = answers ? (
    <Button onClick={close}>Done</Button>
  ) : (
    <>
      <Button variant="tertiary" disabled={saving} onClick={close}>
        {DUE_COPY.cancel}
      </Button>
      <Button loading={saving} busyLabel={DUE_COPY.saving} onClick={() => void save()}>
        {draft.on ? DUE_COPY.save : 'Remove due dates'}
      </Button>
    </>
  );
  return (
    <Dialog
      open
      title={CHANGE}
      busy={saving}
      onClose={close}
      actions={actions}
      returnFocus={answers ? props.listRef : undefined}
    >
      {answers ? (
        <Results people={people} answers={answers} />
      ) : (
        <S.Stack>
          <DueField disabled={saving} due={{ draft, change, wrong: wrong && !dueOf(draft) }} />
          <Review people={people} />
        </S.Stack>
      )}
    </Dialog>
  );
}

/** Selection belongs to this course, filter and page only. */
export function BulkDates({ courseId, listRef, ...list }: BulkProps): JSX.Element {
  const router = useRouter();
  const { chosen, selection, setPicked } = useDateSelection(list.rows);
  const [editing, setEditing] = useState<Eligible[] | null>(null);
  const { ref, height } = useHeight();
  const clear = () => {
    setPicked([]);
    listRef.current?.focus();
  };
  const close = (finished: boolean) => {
    setEditing(null);
    if (finished) {
      setPicked([]);
      refreshAfterChange(router);
    }
  };
  const show = courseId && chosen.length > 0;
  return (
    <>
      {show ? (
        <Choice.Bar ref={ref} aria-label="Selected learners">
          <Choice.Count role="status">{chosen.length} selected</Choice.Count>
          <Choice.Actions>
            <Button disabled={list.busy} onClick={() => setEditing(chosen)}>
              {CHANGE}
            </Button>
          </Choice.Actions>
          <Button variant="tertiary" onClick={clear}>
            Clear
          </Button>
        </Choice.Bar>
      ) : null}
      <LearnersList {...list} selection={courseId ? selection : undefined} />
      {show ? <Choice.Room style={{ height }} /> : null}
      {courseId && editing ? (
        <Editor courseId={courseId} people={editing} onClose={close} listRef={listRef} />
      ) : null}
    </>
  );
}
