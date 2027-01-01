'use client';

import type { Webhook } from '@open-lms/contracts';
import { Button, Dialog, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import * as Parts from '../../sign-in/_screen/styles';
import { renewSecretAction } from '../_actions';
import * as C from '../_copy';
import type { SecretResult } from '../_state/change';
import { SecretStep } from './SecretStep';
import * as S from './styles';
import type { WebhookChanges } from './useWebhookChanges';

export interface NewSecretProps {
  open: boolean;
  webhook: Webhook;
  changes: WebhookChanges;
  onClose: () => void;
}

/** What a new secret does to the one in use, and to the one before it. */
function WhatHappens({ webhook }: { webhook: Webhook }): JSX.Element {
  return (
    <Parts.Stack>
      <S.Soft>{webhook.secretLost ? C.RENEW.lost : C.RENEW.text}</S.Soft>
      {webhook.oldSecretUntil ? <Notice tone="warning">{C.RENEW.again}</Notice> : null}
    </Parts.Stack>
  );
}

interface AskProps {
  pending: boolean;
  onCancel: () => void;
  onRenew: () => void;
}

function AskButtons({ pending, onCancel, onRenew }: AskProps): JSX.Element {
  return (
    <>
      <Button variant="tertiary" disabled={pending} onClick={onCancel}>
        {C.CANCEL}
      </Button>
      <Button loading={pending} busyLabel={C.RENEW.busy} onClick={onRenew}>
        {C.RENEW.submit}
      </Button>
    </>
  );
}

/** Asks first, then shows the new secret once. It is forgotten as the dialog closes. */
export function NewSecret({ open, webhook, changes, onClose }: NewSecretProps): JSX.Element {
  const [secret, setSecret] = useState<string | null>(null);
  const renew = async (): Promise<void> => {
    const seen = { revision: webhook.revision };
    const result = await changes.send<SecretResult>(() => renewSecretAction(webhook.id, seen));
    if (result?.kind === 'renewed') {
      setSecret(result.secret);
    } else {
      // The page says why, and shows the webhook as it is now.
      onClose();
    }
  };
  const finish = (): void => {
    setSecret('');
    changes.say({ tone: 'done', text: C.RENEW.done });
    onClose();
  };
  const { pending } = changes;
  return secret === null ? (
    <Dialog
      open={open}
      onClose={onClose}
      title={C.RENEW.title}
      description={C.hostOf(webhook.url)}
      busy={pending}
      actions={<AskButtons pending={pending} onCancel={onClose} onRenew={() => void renew()} />}
    >
      <WhatHappens webhook={webhook} />
    </Dialog>
  ) : (
    <Dialog
      open={open}
      // Escape or a press beside the dialog must not lose a secret that is shown only once.
      onClose={(reason) => (reason === 'close' ? finish() : undefined)}
      title={C.SECRET.title}
      actions={<Button onClick={finish}>{C.SECRET.close}</Button>}
    >
      <SecretStep secret={secret} />
    </Dialog>
  );
}
