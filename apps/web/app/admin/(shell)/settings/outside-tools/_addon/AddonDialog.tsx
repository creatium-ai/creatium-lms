'use client';

import { ADDON_LIMITS } from '@open-lms/contracts';
import { Button, Dialog, FileDrop, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { Copyable } from '../../../../../_ui/Copyable';
import { Said, Stack } from '../../sign-in/_screen/styles';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { SECRET } from '../../webhooks/_copy';
import { addedTitle, ADDRESSES_LEAD, addressesTitle } from '../_copy/connect';
import { CANCEL, DONE, SAID } from '../_copy/screen';
import { Addresses } from '../_screen/Addresses';
import { Consent } from './Consent';
import { ASK, askTitle, CHOOSE, SECRET_LEAD } from './copy';
import { useAddon, type AddonForm, type AddonStep } from './useAddon';

const ACCEPT = '.json,application/json';

function wordsOf(step: AddonStep): { title: string; lead?: string } {
  if (step.at === 'file') {
    return { title: CHOOSE.title, lead: CHOOSE.lead };
  }
  return step.at === 'ask'
    ? { title: askTitle(step.addon) }
    : {
        title: addedTitle(step.tool.name),
        lead: step.secret === null ? ADDRESSES_LEAD : SECRET_LEAD,
      };
}

/** What its maker needs from us. The secret comes first, as it is not shown again. */
function ForItsMaker({ tool, secret }: Extract<AddonStep, { at: 'done' }>): JSX.Element {
  const start = useRef<HTMLDivElement>(null);
  useEffect(() => {
    start.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <Said ref={start} tabIndex={-1} role="group" aria-label={addressesTitle(tool.name)}>
      <Stack>
        {secret === null ? null : (
          <Copyable label={SECRET.label} value={secret} copy={SECRET.copy} />
        )}
        <Addresses tool={tool} />
      </Stack>
    </Said>
  );
}

function Body({ form, busy }: { form: AddonForm; busy: boolean }): JSX.Element {
  const { step, allow, setAllow, problem, choose } = form;
  if (step.at === 'ask') {
    return <Consent addon={step.addon} allow={allow} onAllow={setAllow} />;
  }
  if (step.at === 'done') {
    return <ForItsMaker {...step} />;
  }
  return (
    <FileDrop
      label={CHOOSE.label}
      hint={CHOOSE.hint}
      dropText={CHOOSE.drop}
      buttonLabel={CHOOSE.button}
      accept={ACCEPT}
      maxBytes={ADDON_LIMITS.file}
      messages={{ type: () => CHOOSE.type, size: () => CHOOSE.size }}
      error={problem ?? undefined}
      disabled={busy}
      value={null}
      onChange={(file) => (file ? void choose(file) : undefined)}
    />
  );
}

interface ActionsProps {
  form: AddonForm;
  busy: boolean;
  onClose: () => void;
}

function Actions({ form: { step, install }, busy, onClose }: ActionsProps): JSX.Element {
  if (step.at === 'done') {
    return <Button onClick={onClose}>{DONE}</Button>;
  }
  return (
    <>
      <Button variant="tertiary" disabled={busy} onClick={onClose}>
        {CANCEL}
      </Button>
      {step.at === 'ask' ? (
        <Button loading={busy} busyLabel={ASK.busy} onClick={() => void install(step.file)}>
          {ASK.submit}
        </Button>
      ) : null}
    </>
  );
}

export interface AddonDialogProps {
  open: boolean;
  changes: Changes;
  onClose: () => void;
}

/** Adds an outside tool from its file: the file, then what it asks for, then our addresses. */
export function AddonDialog({ open, changes, onClose }: AddonDialogProps): JSX.Element {
  const form = useAddon(changes);
  const { step, problem } = form;
  const { title, lead } = wordsOf(step);
  const hasSecret = step.at === 'done' && step.secret !== null;
  const finish = (): void => {
    if (step.at === 'done') {
      changes.say({ tone: 'done', text: SAID.added });
    }
    onClose();
  };
  return (
    <Dialog
      open={open}
      dividers
      title={title}
      description={lead}
      busy={changes.pending}
      // Escape or a press beside the dialog must not lose a secret that is shown only once.
      onClose={(reason) => (hasSecret && reason !== 'close' ? undefined : finish())}
      actions={<Actions form={form} busy={changes.pending} onClose={finish} />}
    >
      <Stack>
        <Body form={form} busy={changes.pending} />
        {step.at === 'ask' && problem ? (
          <Notice tone="warning" role="alert">
            {problem}
          </Notice>
        ) : null}
      </Stack>
    </Dialog>
  );
}
