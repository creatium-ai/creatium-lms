'use client';

import { ConfirmDialog, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { BroughtIntoView } from '../../../../_ui/BroughtIntoView';
import { ActionLink } from '../../../../_ui/parts';
import { coursePath } from '../../../courses/_course/model';
import { ToolsLeftOut } from '../../../courses/_file/Made';
import * as C from '../_copy';
import * as S from './styles';
import type { Restoring } from './useRestore';

/** What came of it, with the way to the new course and what is not in it. */
export function RestoreSaid({ said }: Pick<Restoring, 'said'>): JSX.Element | null {
  if (said === null) {
    return null;
  }
  if ('refused' in said) {
    return (
      <BroughtIntoView message={said}>
        <Notice tone="warning" role="alert">
          {said.refused}
        </Notice>
      </BroughtIntoView>
    );
  }
  const { course, toolsLeftOut } = said.made;
  return (
    <BroughtIntoView message={said}>
      <S.Said>
        <Notice
          tone="info"
          role="status"
          action={<ActionLink href={coursePath(course.id)}>{C.RESTORE.open}</ActionLink>}
        >
          {course.published ? C.AGAIN_TEXT : C.restoredText(course.title)}
        </Notice>
        <ToolsLeftOut toolsLeftOut={toolsLeftOut} />
      </S.Said>
    </BroughtIntoView>
  );
}

/** Says what happens first: the course that is there stays. */
export function RestoreQuestion({ asked, busy, close, confirm }: Restoring): JSX.Element | null {
  return asked === null ? null : (
    <ConfirmDialog
      open
      title={C.RESTORE.title(asked.title)}
      message={`${C.RESTORE.body} ${C.RESTORE.wait}`}
      confirmLabel={C.RESTORE.confirm}
      loading={busy}
      onClose={close}
      onConfirm={confirm}
    />
  );
}
