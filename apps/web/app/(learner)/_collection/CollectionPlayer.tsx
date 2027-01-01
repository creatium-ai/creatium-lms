'use client';

import type {
  CollectionContent,
  CollectionEntries,
  CollectionEntry,
  LaunchResponse,
} from '@open-lms/contracts';
import { Button, ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type RefObject } from 'react';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { useLessonFrame } from '../_course/look';
import { NotOpen } from '../_course/NotOpen';
import { FrameTitle, Sheet } from '../_course/PagePlayer.styles';
import type { PlayerProps } from '../_course/players';
import { useArrival } from '../_course/use-arrival';
import { Stage } from '../_course/Video.styles';
import { COLLECTION_COPY as C, progressText, readersText, TROUBLE } from './copy';
import { EntryForm } from './EntryForm';
import { EntryList } from './EntryList';
import * as S from './styles';
import { useEntries, useRemoving } from './use-entries';

const formOf = ({ content }: LaunchResponse): CollectionContent | undefined =>
  content.kind === 'collection' ? content : undefined;

/** The entry that is typed now: a new one, or one that is there already. */
type Open = { entry: CollectionEntry | null } | null;

/** What was pressed goes with the form or the entry, so the button to add one takes the focus. */
function useBack(open: Open, said: string | null): RefObject<HTMLButtonElement | null> {
  const start = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open === null && (wasOpen.current || said !== null)) {
      start.current?.focus();
    }
    wasOpen.current = open !== null;
  }, [open, said]);
  return start;
}

interface BeginProps {
  form: CollectionContent;
  list: CollectionEntries | null;
  isDone: boolean;
  start: RefObject<HTMLButtonElement | null>;
  onAdd: () => void;
}

function Begin({ form, list, isDone, start, onAdd }: BeginProps): JSX.Element {
  const readers = readersText(form, list?.groups);
  return (
    <S.Start>
      {list === null ? null : (
        <S.Line>{progressText(list.counted, form.entriesNeeded, isDone)}</S.Line>
      )}
      {readers === null ? null : <S.Quiet>{readers}</S.Quiet>}
      <Button ref={start} onClick={onAdd}>
        {C.add}
      </Button>
    </S.Start>
  );
}

interface CollectionProps extends Pick<PlayerProps, 'live'> {
  attemptId: string;
  form: CollectionContent;
  readForm: () => void;
}

/** What somebody does here now: reads, types an entry, or is asked about one to remove. */
function useCollection({ live, attemptId, readForm }: CollectionProps) {
  const entries = useEntries(attemptId, live);
  const [open, setOpen] = useState<Open>(null);
  const [said, setSaid] = useState<string | null>(null);
  const landed = (words: string): void => {
    setOpen(null);
    setSaid(words);
    entries.again();
    void live.refresh();
  };
  const removing = useRemoving({ attemptId, live, onRemoved: () => landed(C.removed) });
  const begin = (entry: CollectionEntry | null): void => {
    setSaid(null);
    setOpen({ entry });
  };
  const changedMeanwhile = (): void => {
    readForm();
    entries.again();
  };
  return {
    entries,
    open,
    said,
    removing,
    landed,
    begin,
    changedMeanwhile,
    askRemove: (entry: CollectionEntry) => {
      setSaid(null);
      removing.ask(entry);
    },
    close: () => setOpen(null),
  };
}
type Doing = ReturnType<typeof useCollection>;

function Typing({ doing, live, attemptId, form }: CollectionProps & { doing: Doing }): JSX.Element {
  const { entries, open, landed, changedMeanwhile, close } = doing;
  const asked = open?.entry ?? null;
  // As it is now: it can be another than when the form opened.
  const entry = entries.list?.items.find(({ id }) => id === asked?.id) ?? asked;
  return (
    <EntryForm
      attemptId={attemptId}
      fields={form.fields}
      seenBy={form.seenBy}
      groups={entries.list?.groups}
      entry={entry}
      onSaved={() => landed(C.saved)}
      onChanged={changedMeanwhile}
      onCancel={close}
      fail={live.fail}
    />
  );
}

const AskRemove = ({ removing }: Pick<Doing, 'removing'>): JSX.Element => (
  <ConfirmDialog
    open={removing.asked !== null}
    title={C.askRemove}
    message={C.askRemoveText}
    confirmLabel={C.remove}
    tone="danger"
    loading={removing.isRemoving}
    onConfirm={() => void removing.confirm()}
    onClose={removing.cancel}
  />
);

function Collection(props: CollectionProps): JSX.Element {
  const doing = useCollection(props);
  const { entries, open, said, removing, begin, askRemove } = doing;
  const start = useBack(open, said);
  // What the author asks people to add.
  const about = props.live.course.course.description;
  return (
    <>
      <VisuallyHidden role="status">{said}</VisuallyHidden>
      {about ? <S.About>{about}</S.About> : null}
      {open === null ? (
        <Begin
          form={props.form}
          list={entries.list}
          isDone={props.live.course.state === 'completed'}
          start={start}
          onAdd={() => begin(null)}
        />
      ) : (
        <Typing key={open.entry?.id ?? 'new'} {...props} doing={doing} />
      )}
      <div role="alert">
        {removing.hasFailed ? <Notice tone="warning">{TROUBLE.notRemoved}</Notice> : null}
      </div>
      <EntryList entries={entries} isTyping={open !== null} onChange={begin} onRemove={askRemove} />
      <AskRemove removing={removing} />
    </>
  );
}

/**
 * A list that the people of a course fill together: one form, and everything that came in.
 * `data-task` tells a theme that entries are still asked for, which comes before the next lesson.
 */
export function CollectionPlayer({ live }: PlayerProps): JSX.Element {
  const { opened: form, failed, again } = useArrival(live, formOf);
  const isFramed = useLessonFrame() !== null;
  const attemptId = live.course.attempt?.attemptId;
  const isDone = live.course.state === 'completed';
  if (form === null || attemptId === undefined) {
    return <NotOpen what="collection" failed={failed} again={again} />;
  }
  return (
    <Stage>
      <Sheet data-task={isDone ? undefined : ''} data-framed={isFramed || undefined}>
        {isFramed ? <FrameTitle aria-hidden="true">{live.course.course.title}</FrameTitle> : null}
        <S.Parts>
          <Collection
            key={attemptId}
            live={live}
            attemptId={attemptId}
            form={form}
            readForm={again}
          />
        </S.Parts>
      </Sheet>
    </Stage>
  );
}
