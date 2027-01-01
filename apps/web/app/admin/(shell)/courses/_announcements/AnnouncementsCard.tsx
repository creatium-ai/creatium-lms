'use client';

import type { CourseAnnouncement } from '@open-lms/contracts';
import { Button, ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { LinkedText } from '../../../../_ui/LinkedText';
import { beginning } from '../../../../_ui/text-parts';
import { unlessOld } from '../../../../_update/old-page';
import { CardTitle, Head, PanelCard } from '../_course/panel-styles';
import { EditButton } from '../_outline/details-styles';
import { AnnouncementDialog } from './AnnouncementDialog';
import { ANNOUNCEMENTS_COPY as C, sentText, wrongText } from './copy';
import * as S from './styles';
import { useAnnouncements, type AnnouncementCalls, type Listed } from './useAnnouncements';

interface CardProps {
  courseId: string;
  published: boolean;
  maySend: boolean;
  first: Listed;
  calls: AnnouncementCalls;
}
/** What is open over the card. `item` is null while a new one is written. */
type Opened = { kind: 'write' | 'delete'; item: CourseAnnouncement | null } | null;

/** The card shows the beginning. All of it is in the window that changes it. */
const SHOWN = 160;

function Row({ item, open }: { item: CourseAnnouncement; open: (to: Opened) => void }) {
  const { title, text, createdAt, editedAt } = item;
  const sent = sentText(item.sent);
  return (
    <li>
      <h3>{title}</h3>
      <p>
        <LinkedText parts={beginning(text, SHOWN).parts} />
      </p>
      <S.Facts>
        <span>
          <LocalDate iso={createdAt} dayFirst />
          {editedAt === null ? null : ', edited'}
        </span>
        {sent === null ? null : <span>{sent}</span>}
        <S.RowWays>
          <EditButton
            type="button"
            aria-label={`${C.edit} ${title}`}
            onClick={() => open({ kind: 'write', item })}
          >
            {C.edit}
          </EditButton>
          <EditButton
            type="button"
            aria-label={`${C.remove} ${title}`}
            onClick={() => open({ kind: 'delete', item })}
          >
            {C.remove}
          </EditButton>
        </S.RowWays>
      </S.Facts>
    </li>
  );
}

interface DeleteProps extends Pick<CardProps, 'courseId'> {
  item: CourseAnnouncement;
  remove: AnnouncementCalls['remove'];
  close: () => void;
}

function Delete({ courseId, item, remove, close }: DeleteProps): JSX.Element {
  const [deleting, setDeleting] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const confirm = async (): Promise<void> => {
    setDeleting(true);
    setWrong(null);
    const kind = await unlessOld(remove({ courseId, announcementId: item.id }), 'lost');
    setDeleting(false);
    if (kind === 'deleted') {
      close();
    } else if (kind !== null) {
      setWrong(wrongText(kind));
    }
  };
  return (
    <ConfirmDialog
      open
      tone="danger"
      phone="sheet"
      title={C.removeTitle}
      message={item.sent ? C.removeSent : C.removeBody}
      confirmLabel={C.remove}
      loading={deleting}
      onConfirm={() => void confirm()}
      onClose={close}
    >
      {wrong === null ? null : (
        <div role="alert">
          <Notice tone="warning">{wrong}</Notice>
        </div>
      )}
    </ConfirmDialog>
  );
}

function Over({ opened, close, ...card }: CardProps & { opened: Opened; close: () => void }) {
  const { courseId, published, maySend, calls } = card;
  if (opened === null) {
    return null;
  }
  const { kind, item } = opened;
  return kind === 'delete' && item !== null ? (
    <Delete courseId={courseId} item={item} remove={calls.remove} close={close} />
  ) : (
    <AnnouncementDialog {...{ courseId, published, maySend, item, calls, close }} />
  );
}

/** What was announced in a course, newest first, with the way to write, change and delete. */
export function AnnouncementsCard(props: CardProps): JSX.Element {
  const { courseId, published, first, calls } = props;
  const title = useId();
  const [opened, open] = useState<Opened>(null);
  const { items, next, state, more } = useAnnouncements(courseId, first, calls);
  const note = items.length === 0 ? C.none : C.draft;
  return (
    <PanelCard role="group" aria-labelledby={title}>
      <Head>
        <CardTitle id={title}>{C.title}</CardTitle>
        <EditButton type="button" onClick={() => open({ kind: 'write', item: null })}>
          {C.write}
        </EditButton>
      </Head>
      {items.length === 0 || !published ? <S.Note>{note}</S.Note> : null}
      <S.List>
        {items.map((item) => (
          <Row key={item.id} item={item} open={open} />
        ))}
      </S.List>
      {state === 'failed' ? <S.Note role="alert">{C.unread}</S.Note> : null}
      {next === null ? null : (
        <Button
          variant="secondary"
          loading={state === 'reading'}
          busyLabel="Loading…"
          onClick={() => void more()}
        >
          {C.more}
        </Button>
      )}
      <Over {...props} opened={opened} close={() => open(null)} />
    </PanelCard>
  );
}
