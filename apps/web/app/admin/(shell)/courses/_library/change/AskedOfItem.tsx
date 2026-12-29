'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { archiveTitle, CHANGE_COPY as C } from './change-copy';
import { EditAssessmentDialog } from './EditAssessmentDialog';
import { EditItemDialog } from './EditItemDialog';
import { ReplaceItemFile } from './ReplaceItemFile';
import type { ItemChanges } from './useItemChanges';

/** The dialog that is open for an item, if one is. */
export function AskedOfItem({ changes }: { changes: ItemChanges }): JSX.Element | null {
  const { asked, busy, close, archive, saved } = changes;
  if (asked === null) {
    return null;
  }
  const { kind, item } = asked;
  if (kind === 'archive') {
    return (
      <ConfirmDialog
        open
        tone="danger"
        title={archiveTitle(item.title)}
        message={C.archiveNote}
        confirmLabel={C.archive}
        loading={busy}
        onClose={close}
        onConfirm={() => void archive(item)}
      />
    );
  }
  if (kind === 'replace') {
    return <ReplaceItemFile item={item} onSaved={saved} onClose={close} />;
  }
  const { content, assessment } = item;
  if (assessment) {
    return <EditAssessmentDialog item={{ ...item, assessment }} saved={saved} close={close} />;
  }
  return content ? (
    <EditItemDialog item={{ ...item, content }} onSaved={saved} onClose={close} />
  ) : null;
}
