'use client';

import { ConfirmDialog } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { useCloseWarning, useHeldBack, useHeldLinks } from '../../courses/_upload/browser';
import { SmallCard } from '../_add/SmallCard';
import * as C from '../_copy/import';
import { wordsFor } from '../_copy/import-change';
import { PEOPLE_TITLE } from '../_copy/people';
import { PEOPLE_PATH } from '../_list/list-state';
import { Checked, toSave } from './Checked';
import { Choosing } from './Choosing';
import { Done } from './Done';
import * as S from './styles';
import { useImport, type ImportRun } from './useImport';
import { Elapsed, Working } from './Working';

const BACK = { href: PEOPLE_PATH, label: PEOPLE_TITLE };

/** Asks before the page is left, until the result is here. */
function LeaveQuestion({ unsure }: { unsure: boolean }): JSX.Element {
  const router = useRouter();
  const [leaving, setLeaving] = useState<string | null>(null);
  useCloseWarning(true);
  useHeldLinks(true, setLeaving);
  useHeldBack(true, setLeaving);
  return (
    <ConfirmDialog
      open={leaving !== null}
      {...(unsure ? C.LEAVING_UNSURE : C.LEAVING)}
      onClose={() => setLeaving(null)}
      onConfirm={() => router.push(leaving ?? PEOPLE_PATH)}
    />
  );
}

function Stage({ run }: { run: ImportRun }): JSX.Element {
  const { stage, problem, update, setUpdate, choose, checkAgain, importAll, startOver } = run;
  switch (stage.kind) {
    case 'choosing':
      return (
        <Choosing
          {...{ problem, update }}
          onUpdate={setUpdate}
          onChoose={choose}
          onAgain={checkAgain}
        />
      );
    case 'checking':
      return <Working key="checking" title={C.checkingFile(stage.file)} about={C.CHECKING_ABOUT} />;
    case 'checked':
      return <Checked {...stage} onImport={importAll} onAnother={startOver} />;
    case 'importing':
      return (
        <Working
          key="importing"
          title={C.importingTitle(toSave(stage.check))}
          about={C.importingAbout(toSave(stage.check))}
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
      return <Done {...stage} onAnother={startOver} />;
  }
}

/** What a screen reader hears when a step is over. Its heading takes focus too. */
function saidOf({ stage }: ImportRun): string {
  if (stage.kind === 'checked') {
    const { counts } = stage.check;
    const words = wordsFor(stage.check);
    return words.counts.map((what) => `${counts[what]} ${words.countCopy[what]}`).join(', ');
  }
  return '';
}

/** Adds the people of a CSV file, and updates those who are here when asked: choose it, see what will happen, then import. */
export function ImportScreen(): JSX.Element {
  const run = useImport();
  const { kind } = run.stage;
  return (
    <SmallCard title={C.IMPORT_TITLE} lead={C.IMPORT_LEAD} back={BACK}>
      <S.Steps>
        <Stage run={run} />
      </S.Steps>
      <VisuallyHidden role="status">{saidOf(run)}</VisuallyHidden>
      {kind === 'importing' || kind === 'finding' ? (
        <LeaveQuestion unsure={kind === 'finding'} />
      ) : null}
    </SmallCard>
  );
}
