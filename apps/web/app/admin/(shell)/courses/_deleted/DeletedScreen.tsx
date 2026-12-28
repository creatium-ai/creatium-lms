'use client';

import { Breadcrumbs, ConfirmDialog, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink, PageStack, ShellLink } from '../../../_ui/parts';
import { coursePath } from '../_course/model';
import { Said } from '../_library/Said';
import { DELETED_COPY as C } from './copy';
import { coursesHref } from './deleted-state';
import { DeletedList, type DeletedListProps } from './DeletedList';
import * as S from './styles';
import { useDeletedChanges, type DeletedChanges, type DeletedSaid } from './useDeletedChanges';

const SaidOf = ({ said }: { said: DeletedSaid }): JSX.Element => (
  <Said
    said={said}
    action={
      said.restoredId ? (
        <ActionLink href={coursePath(said.restoredId)}>{C.open}</ActionLink>
      ) : undefined
    }
  />
);

/** Asked first, because nothing brings it back after this. */
function ForGood({ asked, busy, close, deleteNow }: DeletedChanges): JSX.Element | null {
  return asked === null ? null : (
    <ConfirmDialog
      open
      tone="danger"
      title={C.forGoodTitle(asked.title)}
      message={C.forGoodBody}
      confirmLabel={C.deleteNow}
      loading={busy !== null}
      onClose={close}
      onConfirm={() => deleteNow(asked)}
    />
  );
}

/** The deleted courses: what is kept and how long, then the list to bring one back from. */
export function DeletedScreen(props: Omit<DeletedListProps, 'changes'>): JSX.Element {
  const changes = useDeletedChanges(props.view);
  const trail = [{ label: 'Courses', href: coursesHref(props.view.state) }, { label: C.title }];
  return (
    <PageStack>
      <PageHeader
        breadcrumbs={<Breadcrumbs items={trail} linkComponent={ShellLink} />}
        title={C.title}
        description={C.intro}
      />
      {changes.said === null ? null : (
        <S.Message ref={changes.message} tabIndex={-1}>
          <SaidOf said={changes.said} />
        </S.Message>
      )}
      <DeletedList {...props} changes={changes} />
      <ForGood {...changes} />
    </PageStack>
  );
}
