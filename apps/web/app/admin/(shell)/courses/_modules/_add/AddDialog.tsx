'use client';

import { type JSX, type RefObject } from 'react';
import { Form } from '../../_form/styles';
import { AssignmentFields } from '../../_assignment/AssignmentFields';
import type { AddAssignment } from '../../_assignment/useAssignment';
import { FromLibrary } from '../../_library/pick/FromLibrary';
import type { PackageUpload } from '../../_package/usePackageUpload';
import { calledIn, placeOf, type Draft, type DraftItem, type DraftModule } from '../draft';
import { EDITOR_COPY as C } from '../editor-copy';
import { ADD_COPY } from './add-copy';
import { DirectLessons } from './DirectLessons';
import type { DirectState } from './useDirectLessons';
import { useAdding } from './useAdding';
import { nameOfNew } from './adding';
import { ModuleField } from '../ModuleField';
import type { PackageHost } from '../usePackageItem';
import type { VideoItem } from '../useVideoItem';
import { Actions } from './Actions';
import { Back, Title } from './AddHead';
import * as S from './add-styles';
import { ChooseStep } from './ChooseStep';
import { isLinked, type Choice } from './choices';
import { FileStep } from './FileStep';
import { LessonFields } from './LessonFields';
import { LessonPreview } from './LessonPreview';
import { PackageStep } from './PackageStep';
import { PollFields } from '../PollFields';
import { ToolLessonFields } from '../ToolLessonFields';
import { AddPanel } from './panel';
import { PartsStep } from './parts/PartsStep';
import type { CourseParts } from './parts/useCourseParts';
import { UploadStep } from './UploadStep';
import type { AddForm } from './useAddForm';
import type { AddPoll } from './useAddPoll';
import type { AddTool } from './useAddTool';
import type { LibraryPackage } from './useLibraryPackage';
import type { NewFile } from './useNewFile';
import type { Picking } from './usePicking';
import type { Steps } from './useSteps';

export interface AddDialogProps {
  draft: Draft;
  /** The module it goes to. */
  module: DraftModule;
  /** The step it opens at, where the page asked already what is added. */
  start?: Choice;
  onSave: (item: DraftItem, module: DraftModule) => void;
  /** What was uploaded here got a name. */
  onRename: (item: DraftItem, module: DraftModule) => void;
  packages: PackageHost;
  /** Another module was chosen, or this one got its id. */
  onInto: (moduleKey: string) => void;
  /**
   * A file was uploaded, and is stored as this item, or as so many of which this is the first.
   * `into`: what its module is called.
   */
  onUploaded: (item: DraftItem, into: string, count: number) => void;
  /** A page is written on a screen of its own. */
  onWrite: () => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

interface BodyProps extends AddDialogProps {
  steps: Steps;
  form: AddForm;
  upload: PackageUpload;
  video: VideoItem;
  file: NewFile;
  assignment: AddAssignment;
  tool: AddTool;
  poll: AddPoll;
  picking: Picking;
  direct: DirectState;
  parts: CourseParts;
  library: LibraryPackage;
  limit: string | null;
  onChoose: (choice: Choice) => void;
}

const intoOf = ({ draft, module, onInto }: BodyProps): JSX.Element | null =>
  draft.length > 1 ? <ModuleField draft={draft} value={module.key} onChange={onInto} /> : null;

/** What belongs to the step that is open. */
function Step(props: BodyProps): JSX.Element | null {
  const { packages, steps, form, upload, video, limit } = props;
  const { choice } = steps;
  const into = intoOf(props);
  if (choice === null) {
    return (
      <>
        <DirectLessons state={props.direct} />
        {props.direct.review ? null : <ChooseStep limit={limit} onChoose={props.onChoose} />}
      </>
    );
  }
  const isFull = limit !== null;
  const uploading = { into, note: packages.note, isFull };
  if (choice === 'package') {
    return <PackageStep {...uploading} upload={upload} library={props.library} />;
  }
  if (choice === 'file') {
    return <FileStep adding={props.file} into={into} isFull={isFull} />;
  }
  if (choice === 'assignment') {
    return <AssignmentFields form={props.assignment} into={into} />;
  }
  if (choice === 'tool') {
    return <ToolLessonFields lesson={props.tool} into={into} />;
  }
  if (choice === 'poll') {
    return <PollFields lesson={props.poll} into={into} />;
  }
  return isLinked(choice) ? (
    <S.WithPreview>
      <LessonFields
        {...{ form, into }}
        upload={<UploadStep {...props} {...uploading} />}
        isSending={video.state.stage.kind !== 'choosing'}
      />
      {form.isUpload ? null : <LessonPreview kind={form.kind} title={nameOfNew(form.values)} />}
    </S.WithPreview>
  ) : null;
}

function Body(props: BodyProps): JSX.Element {
  const { steps, picking, limit } = props;
  return (
    <>
      {/* A screen reader has it from the bar at the bottom. */}
      {limit && steps.choice !== null ? <S.Limit aria-hidden>{limit}</S.Limit> : null}
      <Step {...props} />
      {steps.choice === 'course' ? <PartsStep parts={props.parts} into={intoOf(props)} /> : null}
      {/* Only hidden, so the search is still there after a look at another step. */}
      {steps.wasInLibrary ? (
        <div data-library hidden={steps.choice !== 'library'}>
          <FromLibrary
            chosen={picking.chosen}
            added={picking.added}
            isFull={picking.isFull}
            onToggle={picking.toggle}
            into={intoOf(props)}
          />
        </div>
      ) : null}
    </>
  );
}

const labelOf = ({ draft, module }: AddDialogProps): string =>
  C.moduleLabel(placeOf(draft, module), module.title);

function footer(adding: ReturnType<typeof useAdding>, into: string): JSX.Element | undefined {
  const { closing, steps, upload } = adding;
  if (!closing.isIdle) {
    return undefined;
  }
  const closeLabel = upload.refused?.requiresReview ? ADD_COPY.reviewCourse : undefined;
  return (
    <Actions
      {...adding}
      choice={steps.choice}
      into={into}
      onClose={closing.close}
      closeLabel={closeLabel}
    />
  );
}

/** Asks what is added, then only what that kind of lesson needs. It stays open for the next one. */
export function AddDialog(props: AddDialogProps): JSX.Element {
  const adding = useAdding(props);
  const { formId, closing, direct, steps, isBusy } = adding;
  const { choice } = steps;
  const requiresReview = adding.upload.refused?.requiresReview === true;
  const canGoBack = choice !== null && adding.isChoosing && !requiresReview;
  const into = choice === null ? labelOf(props) : calledIn(props.draft, props.module);
  return (
    <>
      <AddPanel
        open
        dividers
        size={requiresReview ? 'md' : 'lg'}
        busy={closing.isSaving || isBusy}
        title={<Title steps={steps} />}
        headerActions={
          canGoBack || direct.review ? (
            <Back onClick={adding.goBack} disabled={isBusy} />
          ) : undefined
        }
        onClose={() => {
          if (!isBusy) {
            closing.close();
          }
        }}
        initialFocus={steps.first}
        returnFocus={props.returnFocus}
        actions={footer(adding, into)}
      >
        <Form id={formId} noValidate data-in-dialog onSubmit={adding.onSubmit}>
          <Body {...props} {...adding} />
        </Form>
      </AddPanel>
      {closing.question}
    </>
  );
}
