'use client';

import { WEBHOOK_LIMITS, type Webhook } from '@open-lms/contracts';
import { Button, ConfirmDialog, EmptyState, Notice, PlusIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { AdminIcon } from '../../../../_ui/AdminIcon';
import { SettingsPageTop, SettingsStack } from '../../../../_ui/settings';
import type { ShellEntry } from '../../../../_ui/shell-model';
import { ChangeNotice } from '../../sign-in/_screen/ChangeNotice';
import { useAsk } from '../../sign-in/_screen/useAsk';
import { removeWebhookAction, testWebhookAction } from '../_actions';
import * as C from '../_copy';
import type { RemoveResult, TestResult } from '../_state/change';
import type { IdChoices, WebhooksView } from '../_state/load';
import { AddWebhook } from './AddWebhook';
import { ChangeEvents } from './ChangeEvents';
import { NewSecret } from './NewSecret';
import * as S from './styles';
import { useWebhookChanges, type WebhookChanges } from './useWebhookChanges';
import { WebhookCard, type WebhookDid } from './WebhookCard';

type Asked = { kind: 'add' } | { kind: 'change' | 'renew' | 'remove'; webhook: Webhook };
interface AskedProps {
  asked: Asked | null;
  open: boolean;
  choices: IdChoices;
  changes: WebhookChanges;
  onClose: () => void;
}

function Remove({
  webhook,
  open,
  changes,
  onClose,
}: Omit<AskedProps, 'asked' | 'choices'> & { webhook: Webhook }) {
  const confirm = async (): Promise<void> => {
    const result = await changes.send<RemoveResult>(() => removeWebhookAction(webhook.id));
    onClose();
    if (result !== null) {
      changes.say({ tone: 'done', text: C.REMOVE.done });
    }
  };
  return (
    <ConfirmDialog
      open={open}
      tone="danger"
      title={C.removeTitle(webhook.url)}
      message={C.REMOVE.text}
      confirmLabel={C.REMOVE.confirm}
      loading={changes.pending}
      onClose={onClose}
      onConfirm={() => void confirm()}
    />
  );
}

function AskedDialog({ asked, choices, ...rest }: AskedProps): JSX.Element | null {
  switch (asked?.kind) {
    case 'add':
      return <AddWebhook {...rest} choices={choices} />;
    case 'change':
      return <ChangeEvents {...rest} webhook={asked.webhook} />;
    case 'renew':
      return <NewSecret {...rest} webhook={asked.webhook} />;
    case 'remove':
      return <Remove {...rest} webhook={asked.webhook} />;
    default:
      return null;
  }
}

const sendTest = async (changes: WebhookChanges, { id }: Webhook): Promise<void> => {
  const result = await changes.send<TestResult>(() => testWebhookAction(id));
  if (result?.kind !== 'tested') {
    return;
  }
  const { delivery } = result;
  changes.say(
    delivery.state === 'sent'
      ? { tone: 'done', text: C.TEST.arrived }
      : { tone: 'problem', text: C.testFailed(delivery) },
  );
};

type Listed = Extract<WebhooksView, { items: unknown }>;

/** What is asked about a webhook, and what a button of its card does. */
function useActs(changes: WebhookChanges) {
  const { ask, ...dialog } = useAsk<Asked>();
  const start = (next: Asked): void => {
    changes.say(null);
    ask(next);
  };
  const act = (what: WebhookDid, webhook: Webhook): void =>
    what === 'test' ? void sendTest(changes, webhook) : start({ kind: what, webhook });
  return { ...dialog, start, act };
}

function Webhooks({ entry, view }: { entry: ShellEntry; view: Listed }): JSX.Element {
  const changes = useWebhookChanges();
  const { asked, open, times, close, start, act } = useActs(changes);
  const { items, needsKey, choices } = view;
  const isFull = items.length >= WEBHOOK_LIMITS.webhooks;
  const add = (
    <Button startIcon={<PlusIcon />} onClick={() => start({ kind: 'add' })}>
      {C.ADD.open}
    </Button>
  );
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} fact={C.LEAD} actions={isFull || needsKey ? null : add} />
      {needsKey ? <Notice tone="warning">{C.NEEDS_KEY}</Notice> : null}
      {/* While a dialog is open, it says itself what is wrong. */}
      <ChangeNotice changes={open ? { ...changes, said: null } : changes} shown={items} />
      {items.length > 0 ? null : (
        <S.ListCard>
          <EmptyState icon={<AdminIcon name="send" />} {...C.EMPTY} />
        </S.ListCard>
      )}
      {items.map((shown) => (
        <WebhookCard
          key={shown.webhook.id}
          {...{ shown, directory: choices.directory }}
          busy={changes.pending}
          onDo={act}
        />
      ))}
      {isFull ? <S.Soft>{C.FULL}</S.Soft> : null}
      {/* A new form each time, so neither an address nor a secret is left in it. */}
      <AskedDialog key={times} {...{ asked, open, choices, changes }} onClose={close} />
    </SettingsStack>
  );
}

/** Settings > Webhooks: the other systems that are told what happens here. */
export function WebhooksScreen({ entry, view }: { entry: ShellEntry; view: WebhooksView }) {
  return 'problem' in view ? (
    <SettingsStack>
      <SettingsPageTop entry={entry} />
      <ProblemCard rows={C.ROWS} clearHref={entry.path} problem={view.problem} />
    </SettingsStack>
  ) : (
    <Webhooks entry={entry} view={view} />
  );
}
