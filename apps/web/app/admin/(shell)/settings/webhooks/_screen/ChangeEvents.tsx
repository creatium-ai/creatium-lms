'use client';

import type { Webhook } from '@open-lms/contracts';
import { Button, Dialog } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { changeWebhookAction } from '../_actions';
import * as C from '../_copy';
import type { ChangeResult } from '../_state/change';
import { EventBoxes } from './EventBoxes';
import type { WebhookChanges } from './useWebhookChanges';

export interface ChangeEventsProps {
  open: boolean;
  webhook: Webhook;
  changes: WebhookChanges;
  onClose: () => void;
}

/** What is sent to an address. The address itself stays: another one gets a secret of its own. */
export function ChangeEvents({ open, webhook, changes, onClose }: ChangeEventsProps): JSX.Element {
  const [events, setEvents] = useState(webhook.events);
  const save = async (): Promise<void> => {
    const body = { events, revision: webhook.revision };
    const result = await changes.send<ChangeResult>(() => changeWebhookAction(webhook.id, body));
    // Also when it was refused: the page says why, and the list may no longer be what is here.
    onClose();
    if (result !== null) {
      changes.say({ tone: 'done', text: C.CHANGE.done });
    }
  };
  const actions = (
    <>
      <Button variant="tertiary" disabled={changes.pending} onClick={onClose}>
        {C.CANCEL}
      </Button>
      <Button
        disabled={events.length === 0}
        loading={changes.pending}
        busyLabel={C.CHANGE.busy}
        onClick={() => void save()}
      >
        {C.CHANGE.submit}
      </Button>
    </>
  );
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={C.CHANGE.title}
      description={C.hostOf(webhook.url)}
      busy={changes.pending}
      actions={actions}
    >
      <EventBoxes chosen={events} onChange={setEvents} />
    </Dialog>
  );
}
