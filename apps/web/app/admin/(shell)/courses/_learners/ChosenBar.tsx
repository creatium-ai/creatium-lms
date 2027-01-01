import { Button } from '@open-lms/maker-ui';
import type { JSX, Ref } from 'react';
import * as Choice from '../../people/_choose/styles';
import { GROUPS_COPY } from '../_groups/groups-copy';
import { BULK_COPY as C, selected } from './bulk-due-copy';

interface ChosenBarProps {
  barRef: Ref<HTMLElement>;
  count: number | 'everyone';
  busy?: boolean;
  /** Left out while nobody's due date can be changed here. */
  onDates?: () => void;
  /** Left out for everyone in the list: a group takes the people of one page. */
  onGroup?: () => void;
  /** Left out where this page is the whole list. */
  onEveryone?: () => void;
  onClear: () => void;
}

/** How many people are chosen in the list, and what can be done with them. */
export function ChosenBar(props: ChosenBarProps): JSX.Element {
  const { barRef, count, busy, onDates, onGroup, onEveryone, onClear } = props;
  return (
    <Choice.Bar ref={barRef} aria-label="Selected learners">
      <Choice.Count role="status">{count === 'everyone' ? C.all : selected(count)}</Choice.Count>
      <Choice.Actions>
        {onGroup ? (
          <Button variant="secondary" disabled={busy} onClick={onGroup}>
            {GROUPS_COPY.addTo}
          </Button>
        ) : null}
        {onDates ? (
          <Button disabled={busy} onClick={onDates}>
            {C.change}
          </Button>
        ) : null}
      </Choice.Actions>
      {onEveryone ? (
        <Button variant="tertiary" onClick={onEveryone}>
          {C.everyone}
        </Button>
      ) : null}
      <Button variant="tertiary" onClick={onClear}>
        Clear
      </Button>
    </Choice.Bar>
  );
}
