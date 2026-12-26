'use client';

import { ChevronLeftIcon, IconButton } from '@open-lms/maker-ui';
import type { JSX, RefObject } from 'react';
import { Form } from '../../_form/styles';
import { FromLibrary } from '../../_library/pick/FromLibrary';
import type { PackageUpload } from '../../_package/usePackageUpload';
import type { Draft, DraftItem, DraftModule } from '../draft';
import { ModuleField } from '../ModuleField';
import type { PackageHost } from '../usePackageItem';
import type { VideoItem } from '../useVideoItem';
import { Actions } from './Actions';
import { ADD_COPY as C, TITLE } from './add-copy';
import * as S from './add-styles';
import { ChooseStep } from './ChooseStep';
import { FileStep } from './FileStep';
import { isLinked, type Choice } from './choices';
import { LessonFields } from './LessonFields';
import { PackageStep } from './PackageStep';
import { AddPanel } from './panel';
import { UploadStep } from './UploadStep';
import type { AddForm } from './useAddForm';
import { useAdding } from './useAdding';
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
  packages: PackageHost;
  /** Another module was chosen, or this one got its id. */
  onInto: (moduleKey: string) => void;
  /** A file was uploaded, and is stored as this item, or as so many of which this is the first. */
  onUploaded: (item: DraftItem, module: DraftModule, count: number) => void;
  /** A page is written on a screen of its own. */
  onWrite: () => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

interface BodyProps extends AddDialogProps {
  steps: Steps;
  form: AddForm;
  upload: PackageUpload;
  file: NewFile;
  video: VideoItem;
  picking: Picking;
  limit: string | null;
  onChoose: (choice: Choice) => void;
}

/** What belongs to the step that is open. */
function Step(props: BodyProps): JSX.Element | null {
  const { draft, module, packages, onInto, steps, form, upload, video, limit } = props;
  const { choice } = steps;
  const into =
    draft.length > 1 ? <ModuleField draft={draft} value={module.key} onChange={onInto} /> : null;
  if (choice === null) {
    return <ChooseStep limit={limit} onChoose={props.onChoose} />;
  }
  const uploading = { into, note: packages.note, isFull: limit !== null };
  if (choice === 'package') {
    return <PackageStep {...uploading} upload={upload} />;
  }
  if (choice === 'file') {
    return <FileStep adding={props.file} into={into} isFull={limit !== null} />;
  }
  return isLinked(choice) ? (
    <LessonFields
      {...{ form, into }}
      upload={<UploadStep {...uploading} video={video} />}
      isSending={video.state.stage.kind !== 'choosing'}
    />
  ) : (
    into
  );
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

/** Asks what is added, then only what that kind of lesson needs. It stays open for the next one. */
export function AddDialog(props: AddDialogProps): JSX.Element {
  const adding = useAdding(props);
  const { formId, upload, video, file, closing, form, steps } = adding;
  const { choice } = steps;
  const uploads = [upload.stage.kind, video.state.stage.kind];
  const canGoBack =
    choice !== null && !file.isSending && uploads.every((kind) => kind === 'choosing');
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
              isStored={uploads.includes('done')}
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
