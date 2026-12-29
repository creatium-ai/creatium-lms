'use client';

import { useId, type FormEvent } from 'react';
import { isCourseFull, isModuleFull, roomIn } from '../changes';
import { calledIn, type Draft, type DraftItem, type DraftModule } from '../draft';
import { LIMIT_COPY } from '../editor-copy';
import type { PackageUpload } from '../../_package/usePackageUpload';
import type { VideoItem } from '../useVideoItem';
import { isLinked, type Choice } from './choices';
import { useDirectLessons } from './useDirectLessons';
import { useAddForm, type AddForm } from './useAddForm';
import { useAddTool } from './useAddTool';
import { useNewFiles } from './useNewFiles';
import { usePicking } from './usePicking';
import { useSteps, type Steps } from './useSteps';
import type { AddDialogProps } from './AddDialog';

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

/** Everything the dialog is made of, and what its buttons do. */
export function useAdding(props: AddDialogProps) {
  const { draft, module, start = null, onWrite } = props;
  const formId = useId();
  const save = (item: DraftItem) => props.onSave(item, module);
  const form = useAddForm({ draft, start, into: calledIn(draft, module), onSave: save });
  const { upload, video, closing } = useNewFiles({ ...props, wentIn: form.wentIn });
  const picking = usePicking({ draft, room: roomIn(draft, module), form, onSave: save });
  const direct = useDirectLessons({ draft, room: picking.room, save, report: form.wentIn });
  const steps = useSteps(start);
  const tool = useAddTool({ draft, form, isWanted: steps.choice === 'tool', onSave: save });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (direct.review) {
      void direct.add();
    } else if (isLinked(steps.choice) && !form.isUpload) {
      form.submit();
    } else if (steps.choice === 'tool') {
      tool.submit();
    }
  };
  const limit = limitOf(draft, module);
  const files = [upload.stage.kind, video.state.stage.kind];
  const state = { formId, upload, video, form, tool, picking, direct, steps, limit, onSubmit };
  return {
    ...state,
    /** No file is on its way or in, neither a package nor a video. */
    isChoosing: files.every((kind) => kind === 'choosing'),
    isStored: files.includes('done'),
    // Only the step that is open can have a file on its way.
    closing: steps.choice === 'video' ? closing.ofVideo : closing.ofPackage,
    ...movesOf({ form, steps, upload, video, onWrite }),
  };
}
