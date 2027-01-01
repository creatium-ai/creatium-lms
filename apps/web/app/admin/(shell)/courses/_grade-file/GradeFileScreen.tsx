'use client';

import type { JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { SmallCard } from '../../people/_add/SmallCard';
import { LeaveQuestion } from '../../people/_import/LeaveQuestion';
import * as S from '../../people/_import/styles';
import { Elapsed, Working } from '../../people/_import/Working';
import { gradebookPath } from '../_gradebook/address';
import { Checked, countsOf, nothingText } from './Checked';
import { Choosing } from './Choosing';
import * as C from './copy';
import { Done } from './Done';
import { useGradeFile, type GradeFileRun } from './useGradeFile';

function Stage({ run, courseId }: { run: GradeFileRun; courseId: string }): JSX.Element {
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
        <Working key="saving" title={C.savingTitle(stage.check.counts.new)} about={C.SAVING_ABOUT}>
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
      return <Done {...stage} courseId={courseId} onAnother={startOver} />;
  }
}

/** What a screen reader hears when the check is over. Its heading takes focus too. */
function saidOf({ stage }: GradeFileRun): string {
  if (stage.kind !== 'checked') {
    return '';
  }
  const counts = countsOf(stage.check).map(([count, what]) => `${count} ${what}`);
  return `${counts.join(', ')}. ${stage.check.seen ? C.CHECK_ABOUT : nothingText(stage.check)}`;
}

/** Corrects the scores of a course from a CSV file: choose it, see what it will do, then save. */
export function GradeFileScreen({ courseId }: { courseId: string }): JSX.Element {
  const run = useGradeFile(courseId);
  const { kind } = run.stage;
  const home = gradebookPath(courseId);
  return (
    <SmallCard
      title={C.GRADE_FILE_TITLE}
      lead={kind === 'choosing' ? C.LEAD : undefined}
      back={{ href: home, label: C.BACK }}
      wide={kind === 'checked'}
    >
      <S.Steps>
        <Stage run={run} courseId={courseId} />
      </S.Steps>
      <VisuallyHidden role="status">{saidOf(run)}</VisuallyHidden>
      {kind === 'saving' || kind === 'finding' ? (
        <LeaveQuestion words={C.LEAVING} home={home} />
      ) : null}
    </SmallCard>
  );
}
