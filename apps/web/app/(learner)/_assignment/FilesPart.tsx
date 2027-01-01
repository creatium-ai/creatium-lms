'use client';

import { HAND_IN_FILE_TYPES } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useId, useRef, type ChangeEvent, type JSX, type RefObject } from 'react';
import { HandInFiles } from '../../_ui/HandInFiles';
import { cloudApi } from '../../admin/(shell)/courses/_cloud-file/cloud-api';
import { CloudOpen } from '../../admin/(shell)/courses/_cloud-file/CloudPart';
import { useCloudPick } from '../../admin/(shell)/courses/_cloud-file/useCloudPick';
import { useCloudSources } from '../../admin/(shell)/courses/_cloud-file/useCloudSources';
import { useFocusBack } from '../../admin/(shell)/courses/_cloud-file/useFocusBack';
import { handInFileAddress } from '../_client/hand-in-files';
import { ASSIGNMENT_COPY as C, DRIVE_WORDS, removeText } from './copy';
import * as S from './styles';
import type { WorkFiles } from './use-work-files';

const DRIVES = cloudApi('/learner-api/me/cloud-files', DRIVE_WORDS);

interface FilesPartProps {
  files: WorkFiles;
  attemptId: string;
  disabled: boolean;
}

interface AddProps {
  hintId: string;
  isBusy: boolean;
  disabled: boolean;
  add: WorkFiles['add'];
}

/** The button stands for the field of the browser, which alone can open the choice of files. */
const AddFiles = ({ hintId, isBusy, disabled, add }: AddProps): JSX.Element => {
  const picker = useRef<HTMLInputElement>(null);
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = [...(event.target.files ?? [])];
    event.target.value = '';
    if (chosen.length > 0) {
      void add(chosen);
    }
  };
  return (
    <>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        aria-label={C.addFile}
        accept={HAND_IN_FILE_TYPES.join(',')}
        onChange={choose}
      />
      <Button
        variant="secondary"
        loading={isBusy}
        busyLabel={C.addingFile}
        disabled={disabled}
        aria-describedby={hintId}
        onClick={() => picker.current?.click()}
      >
        {C.addFile}
      </Button>
    </>
  );
};

interface DriveButtonProps {
  name: string;
  disabled: boolean;
  onPress: () => void;
}

const DriveButton = ({ name, disabled, onPress }: DriveButtonProps): JSX.Element => (
  <Button variant="secondary" disabled={disabled} onClick={onPress}>
    {C.addFrom(name)}
  </Button>
);

/** Closes what was open for a pick, and keeps a copy of it. */
function useDrivePick({ copy }: WorkFiles) {
  const cloud = useCloudPick({
    api: DRIVES,
    onPick: (pick) => {
      cloud.cancel();
      void copy(pick);
    },
    onStart: () => undefined,
  });
  return cloud;
}

interface WaysProps extends Omit<AddProps, 'add'> {
  files: WorkFiles;
  label: RefObject<HTMLElement | null>;
}

/** Choosing a file of this device, or of a drive where the company has set one up. */
function Ways({ files, label, ...device }: WaysProps): JSX.Element {
  const sources = useCloudSources(DRIVES);
  const cloud = useDrivePick(files);
  const { view, problem } = cloud;
  const isOff = device.disabled || device.isBusy;
  const add: AddProps['add'] = (chosen) => {
    // What went wrong at a drive is over.
    cloud.cancel();
    return files.add(chosen);
  };
  useFocusBack(label, view.kind !== 'closed');
  if (view.kind !== 'closed') {
    return (
      <S.Drive>
        <CloudOpen view={view} cloud={cloud} />
      </S.Drive>
    );
  }
  return (
    <>
      <S.Ways>
        <AddFiles {...device} add={add} />
        {sources.map((source) => (
          <DriveButton
            key={source.provider}
            name={source.name}
            disabled={isOff}
            onPress={() => files.hasRoom() && cloud.start(source)}
          />
        ))}
      </S.Ways>
      <S.Problem role="alert">{problem}</S.Problem>
    </>
  );
}

/** Files beside the answer. The button opens the phone's or computer's own way to choose them. */
export function FilesPart({ files, attemptId, disabled }: FilesPartProps): JSX.Element {
  const id = useId();
  const label = useRef<HTMLSpanElement>(null);
  const { kept, problem, isBusy, remove } = files;
  return (
    <S.Files role="group" aria-labelledby={`${id}-label`}>
      <S.Prompt ref={label} id={`${id}-label`} tabIndex={-1}>
        {C.files}
      </S.Prompt>
      <HandInFiles
        label={C.files}
        files={kept}
        hrefOf={(file) => handInFileAddress(attemptId, file.id)}
        action={(file) => (
          <Button
            size="sm"
            variant="tertiary"
            aria-label={removeText(file.name)}
            disabled={disabled || isBusy}
            onClick={() => void remove(file).then(() => label.current?.focus())}
          >
            {C.remove}
          </Button>
        )}
      />
      <Ways files={files} label={label} hintId={`${id}-hint`} isBusy={isBusy} disabled={disabled} />
      <S.Quiet id={`${id}-hint`}>{C.filesHint}</S.Quiet>
      <S.Problem role="alert">{problem}</S.Problem>
    </S.Files>
  );
}
