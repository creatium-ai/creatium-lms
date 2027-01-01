'use client';

import type { CourseBackup } from '@open-lms/contracts';
import type { JSX } from 'react';
import { LocalDate } from '../../../../../(learner)/_courses/LocalDate';
import { leaveFor } from '../../../../../_lms/leave';
import { TouchButton } from '../../../../_ui/TouchButton';
import { readableSize } from '../../../courses/_upload/amounts';
import * as C from '../_copy';
import { downloadPath } from '../_paths';
import * as S from './styles';

interface RowProps {
  file: CourseBackup;
  /** Left out for a person who may not take the content of courses. */
  onRestore?: (file: CourseBackup) => void;
}

const DAY_LENGTH = 'YYYY-MM-DD'.length;

function Row({ file, onRestore }: RowProps): JSX.Element {
  const { id, title, byteSize, createdAt } = file;
  const day = createdAt.slice(0, DAY_LENGTH);
  return (
    <S.Row>
      <S.About>
        <S.Name>{title}</S.Name>
        <S.Facts>
          <S.Fact>
            <LocalDate iso={createdAt} dayFirst />
          </S.Fact>{' '}
          <S.Fact>{readableSize(byteSize)}</S.Fact>
        </S.Facts>
      </S.About>
      {onRestore ? (
        <S.Changes>
          <TouchButton
            variant="secondary"
            aria-label={C.downloadLabel(title, day)}
            onClick={() => leaveFor(downloadPath(id))}
          >
            {C.LIST.download}
          </TouchButton>
          <TouchButton
            variant="tertiary"
            aria-label={C.restoreLabel(title, day)}
            onClick={() => onRestore(file)}
          >
            {C.LIST.restore}
          </TouchButton>
        </S.Changes>
      ) : null}
    </S.Row>
  );
}

export interface FileRowsProps extends Pick<RowProps, 'onRestore'> {
  files: readonly CourseBackup[];
  /** Another page or search is on its way. */
  pending: boolean;
}

/** The files, the newest first. */
export const FileRows = ({ files, pending, onRestore }: FileRowsProps): JSX.Element => (
  <S.Rows aria-label={C.LIST.region} aria-busy={pending || undefined}>
    {files.map((file) => (
      <Row key={file.id} file={file} onRestore={onRestore} />
    ))}
  </S.Rows>
);
