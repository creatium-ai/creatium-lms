'use client';

import type { Webhook, WebhookDelivery } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { When } from '../../audit-log/_screen/When';
import * as Parts from '../../sign-in/_screen/styles';
import * as C from '../_copy';
import type { ShownWebhook } from '../_state/load';
import * as S from './styles';

function DeliveryRow({ delivery }: { delivery: WebhookDelivery }): JSX.Element {
  const { event, courseTitle, happenedAt } = delivery;
  return (
    <Parts.Row>
      <Parts.TokenText>
        <Parts.Value>
          {C.EVENT_LABELS[event]}
          {courseTitle === null ? null : `: ${courseTitle}`}
        </Parts.Value>
        <Parts.Facts>
          <span>{C.stateText(delivery)}</span>
        </Parts.Facts>
      </Parts.TokenText>
      <Parts.Term>
        <When at={happenedAt} />
      </Parts.Term>
    </Parts.Row>
  );
}

function Deliveries({ webhook, deliveries }: ShownWebhook): JSX.Element {
  if (!deliveries?.length) {
    return <S.Soft>{deliveries === null ? C.NOT_LOADED : C.NOTHING_SENT}</S.Soft>;
  }
  return (
    <Parts.ShortRows aria-label={C.withHost(C.LAST, webhook.url)}>
      {deliveries.map((delivery) => (
        <DeliveryRow key={delivery.id} delivery={delivery} />
      ))}
    </Parts.ShortRows>
  );
}

/** Why nothing is sent to it now. */
function WhyNot({ webhook, directory }: { webhook: Webhook; directory: boolean }): JSX.Element {
  return (
    <>
      {webhook.secretLost ? <Notice tone="warning">{C.SECRET_LOST}</Notice> : null}
      {webhook.stopped ? <Notice tone="warning">{C.ADDON_OFF}</Notice> : null}
      {webhook.directoryIds && !directory ? (
        <Notice tone="warning">{C.DIRECTORY_OFF}</Notice>
      ) : null}
    </>
  );
}

export type WebhookDid = 'test' | 'change' | 'renew' | 'remove';

export interface WebhookCardProps {
  shown: ShownWebhook;
  /** A directory sync is in use. */
  directory: boolean;
  /** A change is on its way. */
  busy: boolean;
  onDo: (what: WebhookDid, webhook: Webhook) => void;
}

const ACTIONS = [
  ['test', C.TEST.open],
  ['change', C.CHANGE.open],
  ['renew', C.RENEW.open],
  ['remove', C.REMOVE.open],
] as const;

/** One address: what is sent to it, what can be done with it, and how the last messages went. */
export function WebhookCard({ shown, directory, busy, onDo }: WebhookCardProps): JSX.Element {
  const { webhook } = shown;
  const sharedWith = webhook.directoryIds ? C.DIRECTORY : shown.toolName;
  const actions = ACTIONS.filter(([what]) => what !== 'test' || !webhook.stopped);
  return (
    <S.ListCard aria-busy={busy || undefined}>
      <Parts.Stack>
        <Parts.TokenText>
          <S.Address>{webhook.url}</S.Address>
          <S.Soft>{webhook.events.map((event) => C.EVENT_LABELS[event]).join(', ')}</S.Soft>
          {sharedWith === undefined ? null : <S.Soft>{C.sameIds(sharedWith)}</S.Soft>}
          {webhook.oldSecretUntil ? (
            <S.Soft>
              {C.OLD_SECRET} <When at={webhook.oldSecretUntil} />
            </S.Soft>
          ) : null}
        </Parts.TokenText>
        <WhyNot webhook={webhook} directory={directory} />
        <Parts.RowActions sx={{ justifyContent: 'flex-start' }}>
          {actions.map(([what, label]) => (
            <Button
              key={what}
              variant="secondary"
              size="sm"
              disabled={busy}
              aria-label={C.withHost(label, webhook.url)}
              onClick={() => onDo(what, webhook)}
            >
              {label}
            </Button>
          ))}
        </Parts.RowActions>
        <Parts.Subhead>{C.LAST}</Parts.Subhead>
        <Deliveries {...shown} />
      </Parts.Stack>
    </S.ListCard>
  );
}
