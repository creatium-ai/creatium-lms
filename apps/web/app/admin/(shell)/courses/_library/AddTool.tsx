'use client';
import { CHOICE_EXPIRED } from '@open-lms/contracts';
import { Button, Dialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { newId } from '../../../../_ui/new-id';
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
      <ToolLessonFields lesson={lesson} inLibrary />
      <div role="alert">{failed}</div>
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
  const [key] = useState(newId);
  const lesson = useToolLesson({ was: null, isWanted: true });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const save = async () => {
    const item = lesson.check('new');
    if (item?.content.kind !== 'lti') {
      return;
    }
    setBusy(true);
    const { url, ...rest } = item.content;
    const ok = await addTool({
      key,
      title: item.title,
      content: { ...rest, url: url || undefined },
    }).catch(() => false);
    setBusy(false);
    if (ok === true) {
      onClose();
    } else {
      setFailed(
        ok === 'choice_expired'
          ? CHOICE_EXPIRED
          : 'We couldn’t add this item. Check the link or choose content again.',
      );
    }
  };
  return { lesson, busy, failed, save };
}
