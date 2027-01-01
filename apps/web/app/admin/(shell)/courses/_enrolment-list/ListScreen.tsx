'use client';

import type { JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { SmallCard } from '../../people/_add/SmallCard';
import { LeaveQuestion } from '../../people/_import/LeaveQuestion';
import * as S from '../../people/_import/styles';
import { Elapsed, Working } from '../../people/_import/Working';
import * as A from '../_copy/assign-file';
import * as C from '../_copy/enrolment-list';
import { ASSIGN_PATH, COURSES_PATH } from '../_list/list-state';
import { Checked, warningsOf } from './Checked';
import { Choosing } from './Choosing';
import { Done } from './Done';
import { useList, type ListRun } from './useList';

const BACK = { href: ASSIGN_PATH, label: A.ASSIGN_TITLE };

function Stage({ run }: { run: ListRun }): JSX.Element {
  const { stage, saveAll, startOver } = run;
  switch (stage.kind) {
    case 'choosing':
      return <Choosing {...run} />;
    case 'checking':
      return <Working key="checking" title={A.checkingFile(stage.file)} about={A.CHECKING_ABOUT} />;
    case 'checked':
      return <Checked {...stage} onSave={saveAll} onAnother={startOver} />;
    case 'saving': {
      const { counts } = stage.check;
      return (
        <Working
          key="saving"
          title={C.savingTitle(counts)}
          about={A.savingAbout(C.toChange(counts))}
        >
          <Elapsed />
        </Working>
      );
    }
    case 'finding':
      return (
        <Working key="finding" title={A.FINDING_TITLE} about={C.FINDING_ABOUT}>
          <Elapsed />
        </Working>
      );
    case 'done':
      return <Done {...stage} onAnother={startOver} />;
  }
}

/** What a screen reader hears when the check is over. Its heading takes focus too. */
function saidOf(stage: ListRun['stage']): string {
  if (stage.kind !== 'checked') {
    return '';
  }
  const { check } = stage;
  return [
    check.seen ? A.CHECK_ABOUT : C.nothingText(check),
    ...C.tilesOf(check).map(([count, what]) => `${count} ${what}.`),
    ...warningsOf(check),
  ].join(' ');
}

/** Adds people to courses and takes them out as another system says: choose, look, then save. */
export function ListScreen(): JSX.Element {
  const run = useList();
  const { stage } = run;
  return (
    <SmallCard
      title={C.LIST_TITLE}
      lead={stage.kind === 'choosing' ? C.LIST_LEAD : undefined}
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
