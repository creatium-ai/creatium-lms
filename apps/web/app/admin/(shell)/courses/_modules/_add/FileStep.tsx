'use client';

import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { TextField } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { FILE_LABEL } from '../../../../../_api/lesson-file';
import { FilePart } from '../../_lesson-file/FilePart';
import { ADD_COPY as C } from './add-copy';
import * as S from './add-styles';
import { LessonPreview } from './LessonPreview';
import type { NewFile } from './useNewFile';

export interface FileStepProps {
  adding: NewFile;
  /** Which module it goes to, where there is more than one. */
  into: ReactNode;
  isFull: boolean;
}

/** A file to choose, which is sent at once, and what the lesson is called. */
export function FileStep({ adding, into, isFull }: FileStepProps): JSX.Element {
  const { upload, file, title, setTitle } = adding;
  // What was chosen stays: another module may have the room.
  const isHidden = isFull && upload.stage.kind === 'choosing';
  return (
    <S.WithPreview>
      <S.Steps>
        {isHidden ? null : <FilePart upload={upload} />}
        <S.Two>
          {isHidden ? null : (
            <TextField
              label={C.name}
              placeholder={C.nameExample}
              maxLength={MAX_TITLE_LENGTH}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
          {into}
        </S.Two>
      </S.Steps>
      {file ? (
        <LessonPreview kind="file" title={title} type={FILE_LABEL[file.contentType]} />
      ) : null}
    </S.WithPreview>
  );
}
