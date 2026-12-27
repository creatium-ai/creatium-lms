'use client';

import { IMPORT_LIMITS } from '@open-lms/contracts';
import { Checkbox, FileDrop } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import * as C from '../_copy/import';
import { saveCsv } from './csv-file';
import { FileNeeds, FileProblem } from './FileParts';
import * as S from './styles';
import type { ImportProblem } from './useImport';

const ACCEPT = '.csv,text/csv';

export interface ChoosingProps {
  problem: ImportProblem | null;
  /** Whether people who are here already are updated too. */
  update: boolean;
  onUpdate: (update: boolean) => void;
  onChoose: (file: File) => void;
  onAgain: () => void;
}

/** Where a file goes, and what has to be in it. */
export function Choosing(props: ChoosingProps): JSX.Element {
  const { problem, update, onUpdate, onChoose, onAgain } = props;
  return (
    <>
      {problem ? (
        <FileProblem
          title={problem.title}
          text={problem.text}
          again={problem.again ? { label: C.CHECK_AGAIN, onClick: onAgain } : undefined}
        />
      ) : null}
      <S.Panel>
        <Checkbox
          label={C.UPDATE_LABEL}
          description={C.UPDATE_ABOUT}
          checked={update}
          onChange={onUpdate}
        />
        <FileDrop
          label={C.FILE_LABEL}
          hint={C.FILE_HINT}
          dropText={C.DROP_HERE}
          buttonLabel={C.CHOOSE_FILE}
          accept={ACCEPT}
          maxBytes={IMPORT_LIMITS.bytes}
          messages={{ type: () => C.NOT_CSV, size: () => C.TOO_BIG }}
          value={null}
          onChange={(file) => (file ? onChoose(file) : undefined)}
        />
      </S.Panel>
      <FileNeeds
        title={C.COLUMNS_TITLE}
        about={C.COLUMNS_ABOUT}
        columns={C.COLUMNS}
        example={{ label: C.GET_EXAMPLE, onClick: () => saveCsv(C.EXAMPLE_FILE, C.EXAMPLE_ROWS) }}
      />
    </>
  );
}
