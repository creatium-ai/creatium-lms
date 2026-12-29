'use client';

import type { JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { SmallCard } from '../../people/_add/SmallCard';
import { LeaveQuestion } from '../../people/_import/LeaveQuestion';
import * as S from '../../people/_import/styles';
import { Elapsed, Working } from '../../people/_import/Working';
import { NEW_COURSE } from '../_copy/courses';
import * as C from '../_copy/spreadsheet';
import { ADD_PATH, COURSES_PATH } from '../_list/list-state';
import { Checked, countsOf } from './Checked';
import { Choosing } from './Choosing';
import { Done } from './Done';
import { useSpreadsheet, type SpreadsheetRun, type SpreadsheetStage } from './useSpreadsheet';

const BACK = { href: ADD_PATH, label: NEW_COURSE };

function Stage({ run }: { run: SpreadsheetRun }): JSX.Element {
  const { stage, saveAll, startOver } = run;
  switch (stage.kind) {
    case 'choosing':
      return <Choosing {...run} />;
    case 'checking':
      return <Working key="checking" title={C.checkingFile(stage.file)} about={C.CHECKING_ABOUT} />;
    case 'checked':
      return <Checked {...stage} onSave={saveAll} onAnother={startOver} />;
    case 'saving':
      return (
        <Working
          key="saving"
          title={C.savingTitle(stage.check.courses.length)}
          about={C.SAVING_ABOUT}
        >
          <Elapsed />
        </Working>
      );
    case 'finding':
      return (
        <Working key="finding" title={C.FINDING_TITLE} about={C.FINDING_ABOUT}>
          <Elapsed />
        </Working>
      );
    case 'done':
      return <Done courses={stage.answer.courses} onAnother={startOver} />;
  }
}

/** What a screen reader hears when the check is over. Its heading takes focus too. */
const saidOf = (stage: SpreadsheetStage): string =>
  stage.kind === 'checked'
    ? countsOf(stage.check)
        .map(([count, what]) => `${count} ${what}`)
        .join(', ')
    : '';

/** Makes many courses from a CSV file: choose it, see what it will make, then save them as drafts. */
export function SpreadsheetScreen(): JSX.Element {
  const run = useSpreadsheet();
  const { stage } = run;
  return (
    <SmallCard title={C.SPREADSHEET_TITLE} lead={C.SPREADSHEET_LEAD} back={BACK}>
      <S.Steps>
        <Stage run={run} />
      </S.Steps>
      <VisuallyHidden role="status">{saidOf(stage)}</VisuallyHidden>
      {stage.kind === 'saving' || stage.kind === 'finding' ? (
        <LeaveQuestion words={C.LEAVING} home={COURSES_PATH} />
      ) : null}
    </SmallCard>
  );
}
