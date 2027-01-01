'use client';

import { WEBHOOK_EVENTS, type WebhookEvent } from '@open-lms/contracts';
import { Checkbox } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import * as C from '../_copy';
import * as S from './styles';

export interface EventBoxesProps {
  chosen: readonly WebhookEvent[];
  onChange: (chosen: WebhookEvent[]) => void;
}

/** What a message is sent for. */
export function EventBoxes({ chosen, onChange }: EventBoxesProps): JSX.Element {
  const name = useId();
  const turn = (event: WebhookEvent, isOn: boolean): void =>
    onChange(WEBHOOK_EVENTS.filter((one) => (one === event ? isOn : chosen.includes(one))));
  return (
    <S.Group role="group" aria-labelledby={name}>
      <S.GroupName id={name}>{C.EVENTS}</S.GroupName>
      {WEBHOOK_EVENTS.map((event) => (
        <Checkbox
          key={event}
          label={C.EVENT_LABELS[event]}
          checked={chosen.includes(event)}
          onChange={(isOn) => turn(event, isOn)}
        />
      ))}
      {chosen.length === 0 ? <S.Soft role="status">{C.NO_EVENTS}</S.Soft> : null}
    </S.Group>
  );
}
