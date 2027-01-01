'use client';

import { ENROLMENT_LIST_LIMITS } from '@open-lms/contracts';
import { FileDrop } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { saveCsv } from '../../people/_import/csv-file';
import { FileNeeds, FileProblem } from '../../people/_import/FileParts';
import * as S from '../../people/_import/styles';
import * as A from '../_copy/assign-file';
import * as C from '../_copy/enrolment-list';
import type { ListRun } from './useList';

const ACCEPT = '.csv,.xml,text/csv,text/xml,application/xml';

/** Where the list of another system goes, and what has to be in it. */
export function Choosing({ stage, problem, choose, checkAgain }: ListRun): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  const again = stage.kind === 'choosing' && stage.again === true;
  // The button that asked for another file is gone.
  useEffect(() => (again ? title.current?.focus() : undefined), [again]);
  return (
    <>
      {problem ? (
        <FileProblem
          {...problem}
          again={problem.again ? { label: A.CHECK_AGAIN, onClick: checkAgain } : undefined}
        />
      ) : null}
      <S.Panel>
        <S.Title ref={title} tabIndex={-1}>
          {A.CHOOSE_TITLE}
        </S.Title>
        <FileDrop
          label={A.FILE_LABEL}
          hint={C.FILE_HINT}
          dropText={A.DROP_HERE}
          buttonLabel={A.CHOOSE_FILE}
          accept={ACCEPT}
          maxBytes={ENROLMENT_LIST_LIMITS.bytes}
          messages={{ type: () => C.NOT_A_LIST, size: () => A.TOO_BIG }}
          value={null}
          onChange={(file) => (file ? choose(file) : undefined)}
        />
      </S.Panel>
      <FileNeeds
        title={A.COLUMNS_TITLE}
        about={C.COLUMNS_ABOUT}
        columns={C.COLUMNS}
        example={{ label: A.GET_EXAMPLE, onClick: () => saveCsv(C.EXAMPLE_FILE, C.EXAMPLE_ROWS) }}
      />
    </>
  );
}
