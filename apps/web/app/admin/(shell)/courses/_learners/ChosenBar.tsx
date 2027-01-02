import { Button } from '@open-lms/maker-ui';
import type { JSX, Ref } from 'react';
import * as Choice from '../../people/_choose/styles';
import { GROUPS_COPY } from '../_groups/groups-copy';
import { DATES_COPY } from './dates-copy';

interface ChosenBarProps {
  barRef: Ref<HTMLElement>;
  count: number;
  busy: boolean;
  /** Left out while nobody's due date can be changed here. */
  onDates?: () => void;
  onGroup: () => void;
  onClear: () => void;
}

/** How many people are chosen in the list, and what can be done with them. */
export function ChosenBar(props: ChosenBarProps): JSX.Element {
  const { barRef, count, busy, onDates, onGroup, onClear } = props;
  return (
    <Choice.Bar ref={barRef} aria-label="Selected learners">
      <Choice.Count role="status">{count} selected</Choice.Count>
      <Choice.Actions>
        <Button variant="secondary" disabled={busy} onClick={onGroup}>
          {GROUPS_COPY.addTo}
        </Button>
        {onDates ? (
          <Button disabled={busy} onClick={onDates}>
            {DATES_COPY.change}
          </Button>
        ) : null}
      </Choice.Actions>
      <Button variant="tertiary" onClick={onClear}>
        Clear
      </Button>
    </Choice.Bar>
  );
}
