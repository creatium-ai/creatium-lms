'use client';

import { useId, type FormEvent } from 'react';
import type { PackageUpload } from '../../_package/usePackageUpload';
import { isCourseFull, isModuleFull } from '../changes';
import type { Draft, DraftItem, DraftModule } from '../draft';
import { LIMIT_COPY } from '../editor-copy';
import type { VideoItem } from '../useVideoItem';
import type { AddDialogProps } from './AddDialog';
import { isLinked, type Choice } from './choices';
import { useAddForm, type AddForm } from './useAddForm';
import { useAddTool } from './useAddTool';
import { useNewFile, type NewFile } from './useNewFile';
import { useNewFiles, type NewFiles } from './useNewFiles';
import { usePicking } from './usePicking';
import { useSteps, type Steps } from './useSteps';

/** Why nothing more goes into this module, or null. */
function limitOf(draft: Draft, module: DraftModule): string | null {
  if (isCourseFull(draft)) {
    return LIMIT_COPY.course;
  }
  return isModuleFull(module) ? LIMIT_COPY.module : null;
}

interface MovesProps {
  form: AddForm;
  steps: Steps;
  upload: PackageUpload;
  video: VideoItem;
  onWrite: () => void;
}

/** What the tiles and buttons do that lead from one step to another. */
function movesOf({ form, steps, upload, video, onWrite }: MovesProps) {
  const onChoose = (choice: Choice) => {
    if (choice === 'page') {
      onWrite();
      return;
    }
    if (isLinked(choice)) {
      form.choose(choice);
    }
    steps.go(choice);
  };
  const toStart = () => {
    // "Added" on a button is about the step it was pressed in.
    form.settle();
    steps.go(null);
  };
  const onAnother = () => {
    upload.again();
    video.desk.again();
    toStart();
  };
  return { onChoose, toStart, onAnother };
}

/** What closing does. Only the step that is open can have something on its way. */
function closingOf(choice: Choice | null, { closing }: NewFiles, file: NewFile) {
  if (choice === 'file') {
    return { ...closing.ofPackage, ...file.closing };
  }
  return choice === 'video' ? closing.ofVideo : closing.ofPackage;
}

/** Everything the dialog is made of, and what its buttons do. */
export function useAdding(props: AddDialogProps) {
  const { draft, module, start = null, onWrite } = props;
  const formId = useId();
  const uploads = useNewFiles(props);
  const { upload, video } = uploads;
  const save = (item: DraftItem) => props.onSave(item, module);
  const form = useAddForm({ draft, start, into: module.title, onSave: save });
  const picking = usePicking({ draft, form, onSave: save });
  const file = useNewFile({ draft, form, onSave: save, onClose: props.onClose });
  const steps = useSteps(start);
  const tool = useAddTool({ draft, form, isWanted: steps.choice === 'tool', onSave: save });
  const limit = limitOf(draft, module);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (isLinked(steps.choice) && !form.isUpload) {
      form.submit();
    } else if (steps.choice === 'file' && limit === null) {
      file.submit();
    } else if (steps.choice === 'tool') {
      tool.submit();
    }
  };
  return {
    formId,
    upload,
    file,
    video,
    closing: closingOf(steps.choice, uploads, file),
    form,
    tool,
    picking,
    steps,
    limit,
    onSubmit,
    ...movesOf({ form, steps, upload, video, onWrite }),
  };
}
