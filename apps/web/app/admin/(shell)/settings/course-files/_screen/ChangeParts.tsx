'use client';

import { ConfirmDialog, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { BroughtIntoView } from '../../../../_ui/BroughtIntoView';
import { isFocusLost } from '../../../../_ui/focus-lost';
import { ActionLink } from '../../../../_ui/parts';
import { coursePath } from '../../../courses/_course/model';
import { FILE_COPY } from '../../../courses/_copy/course-file';
import { RoomsLeftOut, ToolsLeftOut } from '../../../courses/_file/Made';
import * as C from '../_copy';
import type { FilesView } from './FileList';
import * as S from './styles';
import type { FileChanges, Said } from './useFileChanges';

function Message({ said }: { said: Said }): JSX.Element {
  if ('refused' in said) {
    return (
      <Notice tone="warning" role="alert">
        {said.refused}
      </Notice>
    );
  }
  if ('done' in said) {
    return (
      <Notice tone="info" role="status">
        {said.done}
      </Notice>
    );
  }
  const { course, toolsLeftOut, roomsLeftOut } = said.made;
  return (
    <>
      <Notice
        tone="info"
        role="status"
        action={<ActionLink href={coursePath(course.id)}>{C.RESTORE.open}</ActionLink>}
      >
        {course.published ? C.AGAIN_TEXT : C.restoredText(course.title)}
      </Notice>
      <Notice tone="info">{FILE_COPY.forEveryone}</Notice>
      <ToolsLeftOut toolsLeftOut={toolsLeftOut} />
      <RoomsLeftOut roomsLeftOut={roomsLeftOut} />
    </>
  );
}

/** What came of it. It takes the focus of a row that left the list. */
export function ChangeSaid({ said, view }: { said: Said; view: FilesView }): JSX.Element {
  const message = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isFocusLost()) {
      message.current?.focus({ preventScroll: true });
    }
  }, [said, view]);
  return (
    <BroughtIntoView message={said}>
      <S.Said ref={message} tabIndex={-1}>
        <Message said={said} />
      </S.Said>
    </BroughtIntoView>
  );
}

/** Says what happens first. */
export function ChangeQuestion({ asked, busy, close, confirm }: FileChanges): JSX.Element | null {
  if (asked === null) {
    return null;
  }
  const words = asked.about === 'delete' ? C.DELETE : C.RESTORE;
  return (
    <ConfirmDialog
      open
      tone={asked.about === 'delete' ? 'danger' : 'default'}
      title={words.title(asked.file.title)}
      message={words.body}
      confirmLabel={words.confirm}
      loading={busy}
      onClose={close}
      onConfirm={confirm}
    />
  );
}
