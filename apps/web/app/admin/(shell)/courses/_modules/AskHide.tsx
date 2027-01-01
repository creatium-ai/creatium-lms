'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import { useEffect, type JSX } from 'react';
import { keptText } from '../_sessions/copy';
import { useSignUpCount } from '../_sessions/useSignedUp';
import { calledIn, type Draft, type DraftItem, type DraftModule } from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import { sessionsHidden } from './hide-actions';
import type { Editor } from './useEditor';

interface HideProps {
  courseId?: string;
  editor: Editor;
}

interface QuestionProps extends HideProps {
  title: string;
  /** The classroom sessions that go out of sight. */
  sessions: readonly DraftItem[];
  hide: () => void;
}

/** Says that nobody loses a place. Where nobody is signed up it hides without a question. */
function Question({ courseId, editor, title, sessions, hide }: QuestionProps): JSX.Element | null {
  const count = useSignUpCount(courseId, sessions);
  const isFree = count === 0;
  useEffect(() => {
    if (isFree) {
      hide();
    }
    // Hiding closes this, so it happens once.
  }, [isFree, hide]);
  return count === undefined || isFree ? null : (
    <ConfirmDialog
      open
      title={C.hideTitle(title)}
      message={keptText(count)}
      confirmLabel={C.hide}
      onClose={editor.close}
      onConfirm={hide}
    />
  );
}

/** Asks before a classroom session goes out of sight. */
export const AskHideItem = ({ item, ...of }: HideProps & { item: DraftItem }): JSX.Element => (
  <Question
    {...of}
    title={item.title}
    sessions={[item]}
    hide={() => of.editor.hideItem(item, true)}
  />
);

/** The same for a module with one in it. */
export const AskHideModule = ({
  draft,
  module,
  ...of
}: HideProps & { draft: Draft; module: DraftModule }): JSX.Element => (
  <Question
    {...of}
    title={calledIn(draft, module)}
    sessions={sessionsHidden(module)}
    hide={() => of.editor.hideModule(module, true)}
  />
);
