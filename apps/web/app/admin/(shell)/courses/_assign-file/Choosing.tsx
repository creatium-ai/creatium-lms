'use client';

import { ASSIGN_FILE_LIMITS } from '@open-lms/contracts';
import { FileDrop } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { ActionLink } from '../../../_ui/parts';
import { saveCsv } from '../../people/_import/csv-file';
import { FileNeeds, FileProblem } from '../../people/_import/FileParts';
import * as S from '../../people/_import/styles';
import * as C from '../_copy/assign-file';
import { FROM_LIST } from '../_copy/enrolment-list';
import { ENROLMENT_LIST_PATH } from '../_list/list-state';
import type { AssignRun } from './useAssignFile';

const ACCEPT = '.csv,text/csv';

/** Where a file of assignments goes, and what has to be in it. */
export function Choosing({ stage, problem, choose, checkAgain }: AssignRun): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  const again = stage.kind === 'choosing' && stage.again === true;
  // The button that asked for another file is gone, and a new visit starts at the top.
  useEffect(() => (again ? title.current?.focus() : undefined), [again]);
  return (
    <>
      {problem ? (
        <FileProblem
          {...problem}
          again={problem.again ? { label: C.CHECK_AGAIN, onClick: checkAgain } : undefined}
        />
      ) : null}
      <S.Panel>
        <S.Title ref={title} tabIndex={-1}>
          {C.CHOOSE_TITLE}
        </S.Title>
        <FileDrop
          label={C.FILE_LABEL}
          hint={C.FILE_HINT}
          dropText={C.DROP_HERE}
          buttonLabel={C.CHOOSE_FILE}
          accept={ACCEPT}
          maxBytes={ASSIGN_FILE_LIMITS.bytes}
          messages={{ type: () => C.NOT_CSV, size: () => C.TOO_BIG }}
          value={null}
          onChange={(file) => (file ? choose(file) : undefined)}
        />
        <div>
          <ActionLink href={ENROLMENT_LIST_PATH}>{FROM_LIST}</ActionLink>
        </div>
      </S.Panel>
      <FileNeeds
        title={C.COLUMNS_TITLE}
        about={C.COLUMNS_ABOUT}
        columns={C.COLUMNS}
        example={{ label: C.GET_EXAMPLE, onClick: () => saveCsv(C.EXAMPLE_FILE, C.exampleRows()) }}
      />
    </>
  );
}
