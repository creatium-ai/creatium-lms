'use client';

import type { PriorLearning } from '@open-lms/contracts';
import { Button, ConfirmDialog, Dialog, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { unlessOld } from '../_update/old-page';
import { removePriorLearningAction } from './actions';
import { FILE, PRIOR, REMOVE, removeTitle, SENT } from './copy';
import { Details } from './Details';
import { myFile, sendFile } from './file';
import { ProofFile } from './ProofFile';
import { Parts } from './styles';

interface MineDialogProps {
  item: PriorLearning;
  /** What went wrong with its file while it was added. */
  problem: string | null;
  /** It is another now, or gone. */
  onChanged: () => void;
  onClose: () => void;
}

function useMine({ item, problem: first, onChanged, onClose }: MineDialogProps) {
  const [problem, setProblem] = useState(first);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const save = async (): Promise<void> => {
    if (file === null) {
      setProblem(FILE.none);
      return;
    }
    setBusy(true);
    const refused = await sendFile(item.id, file);
    setBusy(false);
    setProblem(refused);
    setFile(null);
    // Also after a refusal: it can have been reviewed meanwhile.
    onChanged();
  };
  const remove = async (): Promise<void> => {
    setBusy(true);
    const answer = await unlessOld(removePriorLearningAction(item.id), 'lost' as const);
    setBusy(false);
    setAsking(false);
    if (answer === 'removed') {
      onClose();
    } else {
      setProblem(answer === null ? null : SENT[answer]);
    }
    onChanged();
  };
  return { problem, file, setFile, busy, asking, setAsking, save, remove };
}

type Mine = ReturnType<typeof useMine>;

interface ActionsProps {
  state: PriorLearning['state'];
  mine: Mine;
  onClose: () => void;
}

function Actions({ state, mine, onClose }: ActionsProps): JSX.Element {
  const { busy, save, setAsking } = mine;
  return (
    <>
      {state === 'accepted' ? null : (
        <Button variant="tertiary" disabled={busy} onClick={() => setAsking(true)}>
          {REMOVE.ask}
        </Button>
      )}
      <Button variant="secondary" disabled={busy} onClick={onClose}>
        {PRIOR.close}
      </Button>
      {state === 'waiting' ? (
        <Button loading={busy} busyLabel={PRIOR.saving} onClick={() => void save()}>
          {FILE.send}
        </Button>
      ) : null}
    </>
  );
}

function Remove({ title, mine }: { title: string; mine: Mine }): JSX.Element {
  return (
    <ConfirmDialog
      open
      title={removeTitle(title)}
      message={REMOVE.message}
      confirmLabel={REMOVE.ask}
      tone="danger"
      loading={mine.busy}
      onConfirm={() => void mine.remove()}
      onClose={() => mine.setAsking(false)}
    />
  );
}

/** One of the person's own. It can have another file until it is reviewed. */
export function MineDialog(props: MineDialogProps): JSX.Element {
  const { item, onClose } = props;
  const mine = useMine(props);
  const { problem, busy, asking } = mine;
  if (asking) {
    return <Remove title={item.title} mine={mine} />;
  }
  return (
    <Dialog
      open
      size="form"
      title={item.title}
      busy={busy}
      onClose={onClose}
      actions={<Actions state={item.state} mine={mine} onClose={onClose} />}
    >
      <Parts>
        <Details item={item} file={myFile(item.id)} />
        {item.state === 'waiting' ? (
          <ProofFile
            label={item.file === null ? FILE.add : FILE.replace}
            file={mine.file}
            onChange={mine.setFile}
            disabled={busy}
          />
        ) : null}
        {problem === null ? null : (
          <Notice tone="warning" role="alert">
            {problem}
          </Notice>
        )}
      </Parts>
    </Dialog>
  );
}
