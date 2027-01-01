'use client';

import { useId, type FormEvent } from 'react';
import { isCourseFull, isModuleFull, roomIn } from '../changes';
import { calledIn, type DraftItem } from '../draft';
import { LIMIT_COPY } from '../editor-copy';
import type { PackageUpload } from '../../_package/usePackageUpload';
import type { VideoItem } from '../useVideoItem';
import { useAddAssignment, type AddAssignment } from '../../_assignment/useAssignment';
import { isLinked, type Choice } from './choices';
import { useDirectLessons, type DirectState } from './useDirectLessons';
import { useAddForm, type AddForm } from './useAddForm';
import { useAddPoll, type AddPoll } from './useAddPoll';
import { useAddTool, type AddTool } from './useAddTool';
import { useLibraryPackage, type LibraryPackage } from './useLibraryPackage';
import { useNewFile, type NewFile } from './useNewFile';
import { useNewFiles, type NewFiles } from './useNewFiles';
import { usePicking } from './usePicking';
import { useSteps, type Steps } from './useSteps';
import { useCourseParts, type CourseParts } from './parts/useCourseParts';
import type { AddDialogProps } from './AddDialog';

/** Why nothing more goes into this module, or null. Whole modules go beside it, full or not. */
function limitOf(
  { draft, module }: AddDialogProps,
  choice: Choice | null,
  { ticked }: CourseParts,
): string | null {
  const takesModules = choice === 'course' && ticked.lessons.length === 0;
  if (isCourseFull(draft)) {
    return LIMIT_COPY.course;
  }
  return isModuleFull(module) && !takesModules ? LIMIT_COPY.module : null;
}

interface MovesProps {
  form: AddForm;
  steps: Steps;
  upload: PackageUpload;
  video: VideoItem;
  onWrite: () => void;
  direct: DirectState;
  library: LibraryPackage;
}

/** What the tiles and buttons do that lead from one step to another. */
function movesOf({ form, steps, upload, video, onWrite, direct, library }: MovesProps) {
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
  return { onChoose, onAnother, goBack: backOf(direct, library, toStart) };
}

/** What closing does. Only the step that is open can have something on its way. */
function closingOf(choice: Choice | null, { closing }: NewFiles, file: NewFile) {
  if (choice === 'file') {
    return { ...closing.ofPackage, ...file.closing };
  }
  return choice === 'video' ? closing.ofVideo : closing.ofPackage;
}

/** One step back: out of a part of the step first. */
function backOf(direct: DirectState, library: LibraryPackage, toStart: () => void): () => void {
  if (direct.review) {
    return direct.back;
  }
  return library.target ? library.back : toStart;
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

type MadeOptions = Parameters<typeof useNewFile>[0] & { form: AddForm };

/** The lessons that are made in the dialog: a file, a poll or an assignment. */
function useMade(props: MadeOptions) {
  return {
    file: useNewFile(props),
    poll: useAddPoll(props),
    assignment: useAddAssignment(props),
  };
}

/** Everything the dialog is made of, and what its buttons do. */
export function useAdding(props: AddDialogProps) {
  const { draft, module, start = null, onWrite } = props;
  const formId = useId();
  const save = (item: DraftItem) => props.onSave(item, module);
  const form = useAddForm({ draft, start, into: calledIn(draft, module), onSave: save });
  const files = { ...props, wentIn: form.wentIn };
  const uploads = useNewFiles(files);
  const { upload, video } = uploads;
  const picking = usePicking({ draft, room: roomIn(draft, module), form, onSave: save });
  const direct = useDirectLessons({ draft, room: picking.room, save, report: form.wentIn });
  const made = useMade({ draft, form, onSave: save, onClose: props.onClose });
  const { file } = made;
  const steps = useSteps(start);
  const library = useLibraryPackage(files, steps.title);
  const tool = useAddTool({ draft, form, isWanted: steps.choice === 'tool', onSave: save });
  const parts = useCourseParts(props);
  const limit = limitOf(props, steps.choice, parts);
  const stored = [upload.stage.kind, video.state.stage.kind];
  const state = {
    formId,
    upload,
    video,
    ...made,
    form,
    tool,
    ...{ picking, direct, parts, library },
    steps,
    limit,
    onSubmit: submitOf({ steps, form, direct, ...made, tool, limit }),
  };
  return {
    ...state,
    /** Nothing is on its way, and no package or video is in. */
    isChoosing: !file.isSending && !parts.isBusy && stored.every((kind) => kind === 'choosing'),
    isStored: stored.includes('done'),
    /** Nothing closes the dialog until this is over. */
    isBusy: direct.library.busy || library.isBusy || parts.isBusy,
    closing: closingOf(steps.choice, uploads, file),
    ...movesOf({ ...state, onWrite }),
  };
}
