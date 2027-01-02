'use client';

import type { CourseGlossary, GlossaryTerm } from '@open-lms/contracts';
import { ConfirmDialog, Notice, Switch } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { Note } from '../_announcements/styles';
import { CardTitle, Head, PanelCard } from '../_course/panel-styles';
import { EditButton } from '../_outline/details-styles';
import { GLOSSARY_COPY as C } from './copy';
import type { GlossaryCalls } from './load';
import { TermDialog } from './TermDialog';
import { Terms, Waiting, type Opened } from './Terms';
import { useSaving } from './useSaving';

interface CardProps {
  courseId: string;
  glossary: CourseGlossary;
  calls: GlossaryCalls;
}

const Wrong = ({ text }: { text: string | null }): JSX.Element | null =>
  text === null ? null : (
    <div role="alert">
      <Notice tone="warning">{text}</Notice>
    </div>
  );

/** Whether people can suggest terms. It shows the new state while that is being saved. */
function Suggestions({ courseId, glossary, calls }: CardProps): JSX.Element {
  const { suggestions } = glossary;
  const { saving, wrong, run } = useSaving<'switch'>(() => undefined);
  return (
    <>
      <Switch
        label={C.suggestions}
        description={C.suggestionsAbout}
        checked={saving === null ? suggestions : !suggestions}
        disabled={saving !== null}
        onChange={(on) => void run('switch', () => calls.letSuggest(courseId, on))}
      />
      <Wrong text={wrong} />
    </>
  );
}

interface DeleteProps extends Pick<CardProps, 'courseId'> {
  item: GlossaryTerm;
  remove: GlossaryCalls['remove'];
  close: () => void;
}

function Delete({ courseId, item, remove, close }: DeleteProps): JSX.Element {
  const { saving, wrong, run } = useSaving<'delete'>(close);
  return (
    <ConfirmDialog
      open
      tone="danger"
      phone="sheet"
      title={C.removeTitle}
      message={C.removeBody}
      confirmLabel={C.remove}
      loading={saving !== null}
      onConfirm={() => void run('delete', () => remove({ courseId, termId: item.id }))}
      onClose={close}
    >
      <Wrong text={wrong} />
    </ConfirmDialog>
  );
}

/** The terms of a course, and what people suggest, for someone who may change the course. */
export function GlossaryCard(props: CardProps): JSX.Element {
  const { courseId, glossary, calls } = props;
  const { terms, waiting, waitingCount } = glossary;
  const title = useId();
  const [opened, open] = useState<Opened | null>(null);
  const close = (): void => open(null);
  const { kind, item = null } = opened ?? {};
  return (
    <PanelCard role="group" aria-labelledby={title}>
      <Head>
        <CardTitle id={title}>{C.title}</CardTitle>
        <EditButton
          type="button"
          aria-label={C.newTitle}
          onClick={() => open({ kind: 'write', item: null })}
        >
          {C.add}
        </EditButton>
      </Head>
      {terms.length === 0 ? <Note>{C.none}</Note> : null}
      <Waiting {...{ waiting, waitingCount, open }} />
      <Terms terms={terms} open={open} />
      <Suggestions {...props} />
      {kind === 'delete' && item !== null ? (
        <Delete {...{ courseId, item, close }} remove={calls.remove} />
      ) : null}
      {kind === 'write' || kind === 'review' ? (
        <TermDialog {...{ courseId, item, calls, close }} waiting={kind === 'review'} />
      ) : null}
    </PanelCard>
  );
}
