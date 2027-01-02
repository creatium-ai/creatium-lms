import { Button, Dialog } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type RefObject } from 'react';
import { unlessOld } from '../../../../_update/old-page';
import { changeBulkDueAction } from '../_actions/actions';
import type { DatesResult, DueAnswer } from '../_actions/dates';
import { DueField } from '../_due/DueField';
import { DUE_COPY, dueText } from '../_due/due-copy';
import { dueOf, NO_DUE } from '../_due/model';
import * as S from '../_enrol/styles';
import { DATES_COPY, datesFailed, staysText } from './dates-copy';
import type { Eligible } from './useDateSelection';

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

export interface EditDatesProps {
  courseId: string;
  listRef: RefObject<HTMLDivElement | null>;
  people: Eligible[];
  /** How many more were chosen, whose due date is not their own. */
  others: number;
  onClose: (finished: boolean) => void;
}

function useEditor({ courseId, people, onClose }: EditDatesProps) {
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

function Review({ people }: Pick<EditDatesProps, 'people'>): JSX.Element {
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

/** One due date for the people chosen, and what came of it for each. */
export function EditDates(props: EditDatesProps): JSX.Element {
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
      title={DATES_COPY.change}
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
          {props.others > 0 ? <S.Text>{staysText(props.others)}</S.Text> : null}
        </S.Stack>
      )}
    </Dialog>
  );
}
