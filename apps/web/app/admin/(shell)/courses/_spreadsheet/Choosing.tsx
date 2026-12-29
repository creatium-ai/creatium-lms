'use client';

import { SPREADSHEET_LIMITS } from '@open-lms/contracts';
import { FileDrop } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { saveCsv } from '../../people/_import/csv-file';
import { FileNeeds, FileProblem } from '../../people/_import/FileParts';
import * as S from '../../people/_import/styles';
import * as C from '../_copy/spreadsheet';
import type { SpreadsheetRun } from './useSpreadsheet';

const ACCEPT = '.csv,text/csv';

/** Where a file of courses goes, and what has to be in it. */
export function Choosing(run: SpreadsheetRun): JSX.Element {
  const { problem, choose, checkAgain } = run;
  return (
    <>
      {problem ? (
        <FileProblem
          {...problem}
          again={problem.again ? { label: C.CHECK_AGAIN, onClick: checkAgain } : undefined}
        />
      ) : null}
      <S.Panel>
        <FileDrop
          label={C.FILE_LABEL}
          hint={C.FILE_HINT}
          dropText={C.DROP_HERE}
          buttonLabel={C.CHOOSE_FILE}
          accept={ACCEPT}
          maxBytes={SPREADSHEET_LIMITS.bytes}
          messages={{ type: () => C.NOT_CSV, size: () => C.TOO_BIG }}
          value={null}
          onChange={(file) => (file ? choose(file) : undefined)}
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
