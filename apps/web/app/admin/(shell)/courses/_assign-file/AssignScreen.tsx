'use client';

import type { JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { SmallCard } from '../../people/_add/SmallCard';
import { LeaveQuestion } from '../../people/_import/LeaveQuestion';
import * as S from '../../people/_import/styles';
import { Elapsed, Working } from '../../people/_import/Working';
import * as C from '../_copy/assign-file';
import { COURSES_TITLE } from '../_copy/courses';
import { COURSES_PATH } from '../_list/list-state';
import { Checked, countsOf, nothingText } from './Checked';
import { Choosing } from './Choosing';
import { Done } from './Done';
import { useAssignFile, type AssignRun, type AssignStage } from './useAssignFile';

const BACK = { href: COURSES_PATH, label: COURSES_TITLE };

function Saving({ count }: { count: number }): JSX.Element {
  return (
    <Working key="saving" title={C.savingTitle(count)} about={C.savingAbout(count)}>
      <Elapsed />
    </Working>
  );
}

function Stage({ run }: { run: AssignRun }): JSX.Element {
  const { stage, saveAll, startOver } = run;
  switch (stage.kind) {
    case 'choosing':
      return <Choosing {...run} />;
    case 'checking':
      return <Working key="checking" title={C.checkingFile(stage.file)} about={C.CHECKING_ABOUT} />;
    case 'checked':
      return <Checked {...stage} onSave={saveAll} onAnother={startOver} />;
    case 'saving':
      return <Saving key="saving" count={C.toSave(stage.check.counts)} />;
    case 'finding':
      return (
        <Working key="finding" title={C.FINDING_TITLE} about={C.FINDING_ABOUT}>
          <Elapsed />
        </Working>
      );
    case 'done':
      return <Done {...stage} onAnother={startOver} />;
  }
}

/** What a screen reader hears when the check is over. Its heading takes focus too. */
function saidOf(stage: AssignStage): string {
  if (stage.kind !== 'checked') {
    return '';
  }
  const { counts, daysNotUsed, seen } = stage.check;
  return [
    seen ? C.CHECK_ABOUT : nothingText(stage.check),
    ...countsOf(stage.check).map(([count, what]) => `${count} ${what}.`),
    ...(counts.returns > 0 ? [C.returnsWarning(counts.returns)] : []),
    ...(daysNotUsed > 0 ? [C.daysWarning(daysNotUsed)] : []),
  ].join(' ');
}

/** Assigns courses to people from a CSV file: choose it, see what it will do, then save. */
export function AssignScreen(): JSX.Element {
  const run = useAssignFile();
  const { stage } = run;
  return (
    <SmallCard
      title={C.ASSIGN_TITLE}
      lead={stage.kind === 'choosing' ? C.ASSIGN_LEAD : undefined}
      back={BACK}
      wide={stage.kind === 'checked'}
    >
      <S.Steps>
        <Stage run={run} />
      </S.Steps>
      <VisuallyHidden role="status">{saidOf(stage)}</VisuallyHidden>
      {stage.kind === 'saving' || stage.kind === 'finding' ? (
        <LeaveQuestion
          words={stage.kind === 'finding' ? C.LEAVING_UNSURE : C.LEAVING}
          home={COURSES_PATH}
        />
      ) : null}
    </SmallCard>
  );
}
