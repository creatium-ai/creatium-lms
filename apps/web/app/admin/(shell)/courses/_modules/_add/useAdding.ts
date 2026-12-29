'use client';

import { useId, type FormEvent } from 'react';
import { isCourseFull, isModuleFull, roomIn } from '../changes';
import { calledIn, draftOf, type Draft, type DraftItem, type DraftModule } from '../draft';
import { LIMIT_COPY } from '../editor-copy';
import { useClosing } from '../PackagePart';
import { inModule, usePackageItem } from '../usePackageItem';
import type { PackageUpload } from '../../_package/usePackageUpload';
import { isLinked, type Choice } from './choices';
import { useDirectLessons } from './useDirectLessons';
import { useAddForm, type AddForm } from './useAddForm';
import { useAddTool } from './useAddTool';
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

/** The upload of a package. Its module may have no id before it. */
function useNewPackage(
  props: AddDialogProps,
  wentIn: (titles: readonly string[]) => void,
): PackageUpload {
  const { draft, module, packages, onInto, onUploaded, onClose } = props;
  return usePackageItem({
    host: packages,
    has: 'nothing',
    place: inModule(draft, module),
    onPlaced: onInto,
    onAdded: ({ itemId, itemIds = [itemId], course: stored }) => {
      const saved = draftOf(stored);
      const home = saved.find(({ items }) => items.some(({ id }) => id === itemId));
      const item = home?.items.find(({ id }) => id === itemId);
      if (item && home) {
        onUploaded(item, calledIn(saved, home), itemIds.length);
        wentIn(itemIds.map(() => item.title));
      }
    },
    onClose,
  });
}

interface MovesProps {
  form: AddForm;
  steps: Steps;
  upload: PackageUpload;
  onWrite: () => void;
}

/** What the tiles and buttons do that lead from one step to another. */
function movesOf({ form, steps, upload, onWrite }: MovesProps) {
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
  const upload = useNewPackage(props, form.wentIn);
  const closing = useClosing(upload, props.onClose);
  const picking = usePicking({ draft, room: roomIn(draft, module), form, onSave: save });
  const direct = useDirectLessons({ draft, room: picking.room, save, report: form.wentIn });
  const steps = useSteps(start);
  const tool = useAddTool({ draft, form, isWanted: steps.choice === 'tool', onSave: save });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (direct.review) {
      void direct.add();
    } else if (isLinked(steps.choice)) {
      form.submit();
    } else if (steps.choice === 'tool') {
      tool.submit();
    }
  };
  const limit = limitOf(draft, module);
  const state = { formId, upload, closing, form, tool, picking, direct, steps, limit, onSubmit };
  return {
    ...state,
    ...movesOf({ form, steps, upload, onWrite }),
  };
}
