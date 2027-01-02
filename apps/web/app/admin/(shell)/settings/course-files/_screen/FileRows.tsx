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
  onDelete: (file: CourseBackup) => void;
}

const DAY_LENGTH = 'YYYY-MM-DD'.length;

function Buttons({ file, onRestore, onDelete }: RowProps): JSX.Element {
  const { id, title, createdAt } = file;
  const day = createdAt.slice(0, DAY_LENGTH);
  return (
    <S.Changes>
      {onRestore ? (
        <>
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
        </>
      ) : null}
      <S.DeleteNow
        variant="tertiary"
        aria-label={C.deleteLabel(title, day)}
        onClick={() => onDelete(file)}
      >
        {C.LIST.delete}
      </S.DeleteNow>
    </S.Changes>
  );
}

function Row(props: RowProps): JSX.Element {
  const { title, byteSize, createdAt, courseGone } = props.file;
  return (
    <S.Row>
      <S.About>
        <S.Name>{title}</S.Name>
        <S.Facts>
          <S.Fact>
            <LocalDate iso={createdAt} dayFirst />
          </S.Fact>{' '}
          <S.Fact>{readableSize(byteSize)}</S.Fact>{' '}
          {courseGone ? <S.Fact>{C.LIST.courseGone}</S.Fact> : null}
        </S.Facts>
      </S.About>
      <Buttons {...props} />
    </S.Row>
  );
}

export interface FileRowsProps extends Omit<RowProps, 'file'> {
  files: readonly CourseBackup[];
  /** Another page or search is on its way. */
  pending: boolean;
}

/** The files, the newest first. */
export const FileRows = ({ files, pending, ...asks }: FileRowsProps): JSX.Element => (
  <S.Rows aria-label={C.LIST.region} aria-busy={pending || undefined}>
    {files.map((file) => (
      <Row key={file.id} file={file} {...asks} />
    ))}
  </S.Rows>
);
