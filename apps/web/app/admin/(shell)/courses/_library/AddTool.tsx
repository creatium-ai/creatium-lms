'use client';
import { Button, Dialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { ToolLessonFields } from '../_modules/ToolLessonFields';
import { useToolLesson } from '../_modules/useToolLesson';
import type { AddChooserProps } from './AddChooser';
import { addTool } from './add-tool-action';

export function AddTool({
  onClose,
  returnFocus,
}: Pick<AddChooserProps, 'onClose' | 'returnFocus'>): JSX.Element {
  const { lesson, busy, failed, save } = useAddTool(onClose);
  return (
    <Dialog
      open
      title="Add an outside tool to the library"
      onClose={onClose}
      returnFocus={returnFocus}
    >
      <ToolLessonFields lesson={lesson} />
      <div role="alert">
        {failed ? 'We couldn’t add this item. Check the link or choose content again.' : null}
      </div>
      <Button
        size="lg"
        type="button"
        loading={busy}
        disabled={lesson.view?.kind !== 'list'}
        onClick={() => void save()}
      >
        Add to library
      </Button>
    </Dialog>
  );
}

function useAddTool(onClose: () => void) {
  const lesson = useToolLesson({ was: null, isWanted: true });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = async () => {
    const item = lesson.check('new');
    if (item?.content.kind !== 'lti') {
      return;
    }
    setBusy(true);
    const { url, ...rest } = item.content;
    const ok = await addTool({
      title: item.title,
      content: { ...rest, url: url || undefined },
    }).catch(() => false);
    setBusy(false);
    setFailed(!ok);
    if (ok) {
      onClose();
    }
  };
  return { lesson, busy, failed, save };
}
