'use client';

import { useId, type FormEvent } from 'react';
import { isCourseFull, isModuleFull, roomIn } from '../changes';
import { calledIn, type Draft, type DraftItem, type DraftModule } from '../draft';
import { LIMIT_COPY } from '../editor-copy';
import type { PackageUpload } from '../../_package/usePackageUpload';
import type { VideoItem } from '../useVideoItem';
import { useAddAssignment, type AddAssignment } from '../../_assignment/useAssignment';
import { isLinked, type Choice } from './choices';
import { useDirectLessons, type DirectState } from './useDirectLessons';
import { useAddForm, type AddForm } from './useAddForm';
import { useAddPoll, type AddPoll } from './useAddPoll';
import { useAddTool, type AddTool } from './useAddTool';
import { useNewFile, type NewFile } from './useNewFile';
import { useNewFiles, type NewFiles } from './useNewFiles';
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

/** What closing does. Only the step that is open can have something on its way. */
function closingOf(choice: Choice | null, { closing }: NewFiles, file: NewFile) {
  if (choice === 'file') {
    return { ...closing.ofPackage, ...file.closing };
  }
  return choice === 'video' ? closing.ofVideo : closing.ofPackage;
}

interface SubmitProps {
  steps: Steps;
  form: AddForm;
  direct: DirectState;
  file: NewFile;
  tool: AddTool;
  poll: AddPoll;
  assignment: AddAssignment;
  limit: string | null;
}

/** What goes in only while there is room, by the step that it has. */
const NEEDS_ROOM = ['file', 'poll', 'assignment'] as const;

/** Adds what the step that is open has. */
const submitOf = (props: SubmitProps) => (event: FormEvent) => {
  event.preventDefault();
  const { steps, form, direct, tool, limit } = props;
  const made = NEEDS_ROOM.find((choice) => choice === steps.choice);
  if (direct.review) {
    void direct.add();
  } else if (isLinked(steps.choice) && !form.isUpload) {
    form.submit();
  } else if (made && limit === null) {
    props[made].submit();
  } else if (steps.choice === 'tool') {
    tool.submit();
  }
};

/** Everything the dialog is made of, and what its buttons do. */
export function useAdding(props: AddDialogProps) {
  const { draft, module, start = null, onWrite } = props;
  const formId = useId();
  const save = (item: DraftItem) => props.onSave(item, module);
  const form = useAddForm({ draft, start, into: calledIn(draft, module), onSave: save });
  const uploads = useNewFiles({ ...props, wentIn: form.wentIn });
  const { upload, video } = uploads;
  const picking = usePicking({ draft, room: roomIn(draft, module), form, onSave: save });
  const direct = useDirectLessons({ draft, room: picking.room, save, report: form.wentIn });
  const file = useNewFile({ draft, form, onSave: save, onClose: props.onClose });
  const steps = useSteps(start);
  const tool = useAddTool({ draft, form, isWanted: steps.choice === 'tool', onSave: save });
  const poll = useAddPoll({ draft, form, onSave: save });
  const assignment = useAddAssignment({ draft, form, onSave: save });
  const limit = limitOf(draft, module);
  const onSubmit = submitOf({ steps, form, direct, file, tool, poll, assignment, limit });
  const stored = [upload.stage.kind, video.state.stage.kind];
  const state = {
    formId,
    upload,
    video,
    file,
    form,
    tool,
    poll,
    assignment,
    picking,
    direct,
    steps,
    limit,
    onSubmit,
  };
  return {
    ...state,
    /** Nothing is on its way, and no package or video is in. */
    isChoosing: !file.isSending && stored.every((kind) => kind === 'choosing'),
    isStored: stored.includes('done'),
    closing: closingOf(steps.choice, uploads, file),
    ...movesOf({ form, steps, upload, video, onWrite }),
  };
}
