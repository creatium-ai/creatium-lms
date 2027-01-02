'use client';

import {
  CALENDAR_EVENT_LIMITS,
  type CalendarEvent,
  type CalendarEventsWhen,
} from '@open-lms/contracts';
import { Button, ConfirmDialog, PageHeader, PlusIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import type { ListProblem } from '../../../_list/problem';
import { ProblemCard } from '../../../_list/ProblemCard';
import { LinkTabs } from '../../../_ui/LinkTabs';
import { Fact, PageStack } from '../../../_ui/parts';
import type { ShellEntry } from '../../../_ui/shell-model';
import { Soft } from '../../settings/people-fields/_screen/styles';
import { ChangeNotice } from '../../settings/sign-in/_screen/ChangeNotice';
import { useChanges, type Changes } from '../../settings/sign-in/_screen/useChanges';
import { deleteEventAction } from '../_actions';
import * as C from '../_copy';
import { ImportDialog } from '../_import/ImportDialog';
import { EventDialog } from './EventDialog';
import { EventList, type Asked } from './EventList';
import { tell } from './useEvent';

type View = { items: readonly CalendarEvent[] } | { problem: ListProblem };

interface AskedProps {
  asked: Asked | null;
  forAll: boolean;
  changes: Changes;
  close: () => void;
}

/** The dialog that is open, if one is. */
function Dialogs({ asked, forAll, changes, close }: AskedProps): JSX.Element | null {
  if (asked === null) {
    return null;
  }
  if (asked.kind === 'form') {
    return <EventDialog was={asked.event} forAll={forAll} changes={changes} onClose={close} />;
  }
  if (asked.kind === 'import') {
    return <ImportDialog changes={changes} onClose={close} />;
  }
  const { id, revision } = asked.event;
  const remove = async (): Promise<void> => {
    close();
    tell(changes, await changes.run(() => deleteEventAction(id, revision)), C.SAID.deleted);
  };
  return (
    <ConfirmDialog
      open
      tone="danger"
      title={C.REMOVE.title}
      message={C.REMOVE.message}
      confirmLabel={C.REMOVE.button}
      onClose={close}
      onConfirm={() => void remove()}
    />
  );
}

function useAsked(changes: Changes) {
  const [asked, setAsked] = useState<Asked | null>(null);
  const ask = (next: Asked): void => {
    changes.say(null);
    setAsked(next);
  };
  return { asked, ask, close: () => setAsked(null) };
}

export interface CalendarScreenProps {
  entry: ShellEntry;
  when: CalendarEventsWhen;
  /** Whether the person may plan for more than the people of one course. */
  forAll: boolean;
  view: View;
}

/** The company's own events, for those who plan them. */
export function CalendarScreen({ entry, when, forAll, view }: CalendarScreenProps): JSX.Element {
  const changes = useChanges();
  const { asked, ask, close } = useAsked(changes);
  const isFull = 'items' in view && view.items.length >= CALENDAR_EVENT_LIMITS[when];
  return (
    <PageStack>
      <PageHeader
        title={entry.label}
        description={<Fact>{C.LEAD}</Fact>}
        actions={
          <>
            {forAll ? (
              <Button variant="secondary" onClick={() => ask({ kind: 'import' })}>
                {C.IMPORT}
              </Button>
            ) : null}
            <Button startIcon={<PlusIcon />} onClick={() => ask({ kind: 'form', event: null })}>
              {C.ADD}
            </Button>
          </>
        }
      />
      <LinkTabs label={entry.label} tabs={C.TABS} current={when} />
      {/* The dialog says what is about itself. */}
      {asked === null ? <ChangeNotice changes={changes} shown={view} /> : null}
      {'problem' in view ? (
        <ProblemCard rows={C.ROWS} clearHref={entry.path} problem={view.problem} />
      ) : (
        <EventList items={view.items} when={when} label={entry.label} ask={ask} />
      )}
      {isFull ? <Soft>{C.FOOT[when]}</Soft> : null}
      <Dialogs asked={asked} forAll={forAll} changes={changes} close={close} />
    </PageStack>
  );
}
