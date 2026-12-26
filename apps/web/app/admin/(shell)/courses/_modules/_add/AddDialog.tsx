'use client';

import { ChevronLeftIcon, IconButton } from '@open-lms/maker-ui';
import { useId, type FormEvent, type JSX, type RefObject } from 'react';
import { Form } from '../../_form/styles';
import { FromLibrary } from '../../_library/pick/FromLibrary';
import type { PackageUpload } from '../../_package/usePackageUpload';
import { isCourseFull, isModuleFull } from '../changes';
import type { Draft, DraftItem, DraftModule } from '../draft';
import { LIMIT_COPY } from '../editor-copy';
import { ModuleField } from '../ModuleField';
import { usePackageClosing } from '../PackagePart';
import type { PackageHost } from '../usePackageItem';
import { Actions } from './Actions';
import { ADD_COPY as C, TITLE } from './add-copy';
import * as S from './add-styles';
import { ChooseStep } from './ChooseStep';
import { FileStep } from './FileStep';
import { isLinked, type Choice } from './choices';
import { LessonFields } from './LessonFields';
import { PackageStep } from './PackageStep';
import { AddPanel } from './panel';
import { useAddForm, type AddForm } from './useAddForm';
import { useNewFile, type NewFile } from './useNewFile';
import { useNewPackage } from './useNewPackage';
import { usePicking, type Picking } from './usePicking';
import { useSteps, type Steps } from './useSteps';

export interface AddDialogProps {
  draft: Draft;
  /** The module it goes to. */
  module: DraftModule;
  /** The step it opens at, where the page asked already what is added. */
  start?: Choice;
  onSave: (item: DraftItem, module: DraftModule) => void;
  packages: PackageHost;
  /** Another module was chosen, or this one got its id. */
  onInto: (moduleKey: string) => void;
  /** A package was uploaded, and is stored as this item, or as so many of which this is the first. */
  onUploaded: (item: DraftItem, module: DraftModule, count: number) => void;
  /** A page is written on a screen of its own. */
  onWrite: () => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** Why nothing more goes into this module, or null. */
function limitOf(draft: Draft, module: DraftModule): string | null {
  if (isCourseFull(draft)) {
    return LIMIT_COPY.course;
  }
  return isModuleFull(module) ? LIMIT_COPY.module : null;
}

interface BodyProps extends AddDialogProps {
  steps: Steps;
  form: AddForm;
  upload: PackageUpload;
  file: NewFile;
  picking: Picking;
  limit: string | null;
  onChoose: (choice: Choice) => void;
}

/** What belongs to the step that is open. */
function Step(props: BodyProps): JSX.Element | null {
  const { draft, module, packages, onInto, steps, form, upload, limit } = props;
  const { choice } = steps;
  const into =
    draft.length > 1 ? <ModuleField draft={draft} value={module.key} onChange={onInto} /> : null;
  if (choice === null) {
    return <ChooseStep limit={limit} onChoose={props.onChoose} />;
  }
  if (choice === 'package') {
    return <PackageStep {...{ upload, into }} note={packages.note} isFull={limit !== null} />;
  }
  if (choice === 'file') {
    return <FileStep adding={props.file} into={into} isFull={limit !== null} />;
  }
  return isLinked(choice) ? <LessonFields form={form} into={into} /> : into;
}

function Body(props: BodyProps): JSX.Element {
  const { steps, picking, limit } = props;
  return (
    <>
      {/* A screen reader has it from the bar at the bottom. */}
      {limit && steps.choice !== null ? <S.Limit aria-hidden>{limit}</S.Limit> : null}
      <Step {...props} />
      {/* Only hidden, so the search is still there after a look at another step. */}
      {steps.wasInLibrary ? (
        <div hidden={steps.choice !== 'library'}>
          <FromLibrary onAdd={picking.pick} added={picking.added} isFull={limit !== null} />
        </div>
      ) : null}
    </>
  );
}

const titleOf = (choice: Choice | null): string =>
  choice === null || choice === 'page' ? C.ask : TITLE[choice];

const Title = ({ steps: { title, choice } }: { steps: Steps }): JSX.Element => (
  <S.Title ref={title} tabIndex={-1}>
    {titleOf(choice)}
  </S.Title>
);

const Back = ({ onClick }: { onClick: () => void }): JSX.Element => (
  <IconButton size="md" variant="secondary" aria-label={C.back} onClick={onClick}>
    <ChevronLeftIcon size={18} />
  </IconButton>
);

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
function useAdding(props: AddDialogProps) {
  const { draft, module, start = null, onWrite } = props;
  const formId = useId();
  const upload = useNewPackage(props);
  const packageClosing = usePackageClosing(upload, props.onClose);
  const save = (item: DraftItem) => props.onSave(item, module);
  const form = useAddForm({ draft, start, into: module.title, onSave: save });
  const picking = usePicking({ draft, form, onSave: save });
  const file = useNewFile({ draft, form, onSave: save, onClose: props.onClose });
  // Only one of the two can be on its way: there is no way to another step meanwhile.
  const closing = file.isSending ? { ...packageClosing, ...file.closing } : packageClosing;
  const steps = useSteps(start);
  const limit = limitOf(draft, module);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (isLinked(steps.choice)) {
      form.submit();
    } else if (steps.choice === 'file' && limit === null) {
      file.submit();
    }
  };
  return {
    formId,
    upload,
    file,
    closing,
    form,
    picking,
    steps,
    limit,
    onSubmit,
    ...movesOf({ form, steps, upload, onWrite }),
  };
}

/** Asks what is added, then only what that kind of lesson needs. It stays open for the next one. */
export function AddDialog(props: AddDialogProps): JSX.Element {
  const adding = useAdding(props);
  const { formId, upload, file, closing, form, steps } = adding;
  const { choice } = steps;
  const canGoBack = choice !== null && upload.stage.kind === 'choosing' && !file.isSending;
  const hasFoot = closing.isIdle && (choice !== null || form.added.length > 0);
  return (
    <>
      <AddPanel
        open
        dividers
        size="lg"
        busy={closing.isSaving}
        title={<Title steps={steps} />}
        headerActions={canGoBack ? <Back onClick={adding.toStart} /> : undefined}
        onClose={closing.close}
        initialFocus={steps.first}
        returnFocus={props.returnFocus}
        actions={
          hasFoot ? (
            <Actions
              {...adding}
              choice={choice}
              into={props.module.title}
              onClose={closing.close}
            />
          ) : undefined
        }
      >
        <Form id={formId} noValidate data-in-dialog onSubmit={adding.onSubmit}>
          <Body {...props} {...adding} />
        </Form>
      </AddPanel>
      {closing.question}
    </>
  );
}
