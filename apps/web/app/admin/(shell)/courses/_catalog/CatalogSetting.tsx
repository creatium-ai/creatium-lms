'use client';

import { Button, Switch } from '@open-lms/maker-ui';
import { styled } from '@mui/material/styles';
import { useLayoutEffect, useRef, useState } from 'react';
import { RetryButton } from '../../../_ui/StateActions';
import { CardTitle, Head, PanelCard } from '../_course/panel-styles';
import {
  FAILED,
  REFUSED,
  SAVED,
  SAVING,
  UNKNOWN,
  useCatalog,
  type CatalogProps,
  type CatalogState,
  type Status,
} from './use-catalog';

/** Under the words of the switch: the buttons, or how the last change went. */
const Below = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 12,
  marginTop: 16,
  '&:empty': { display: 'none' },
  '& > p': { margin: 0 },
});

function Feedback({ status }: { status: Status | null }) {
  return (
    <Below>
      {status === UNKNOWN ? (
        <p role="alert">We couldn’t check the saved setting. Check again before editing.</p>
      ) : null}
      {status === REFUSED ? (
        <p role="alert" tabIndex={-1}>
          You can no longer change this setting.
        </p>
      ) : null}
      {status === FAILED ? (
        <p role="alert">The setting hasn’t changed. Try saving again or cancel your edit.</p>
      ) : null}
      {status === SAVED ? <p role="status">Enrollment setting saved.</p> : null}
    </Below>
  );
}

/** The switch, or the words that say why it can't be used any more. */
const NEXT_FOCUS = '[role="switch"]:enabled, [role="alert"][tabindex]';

function useSwitchFocus(editing: boolean) {
  const card = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  // Before the page is painted: the button that had the focus is gone by then.
  useLayoutEffect(() => {
    if (!editing && focused.current) {
      focused.current = false;
      card.current?.querySelector<HTMLElement>(NEXT_FOCUS)?.focus();
    }
  }, [editing]);
  return {
    card,
    actions: {
      onFocus: () => {
        focused.current = true;
      },
      onBlur: () => {
        focused.current = false;
      },
    },
  };
}

function NotLoaded() {
  return (
    <PanelCard>
      <Head>
        <CardTitle>Enrollment</CardTitle>
      </Head>
      <p role="alert">We could not load the enrollment setting.</p>
      <RetryButton statusAlign="start" />
    </PanelCard>
  );
}

const WHO_CAN_JOIN = {
  now: 'Only people who have never been enrolled in it can join.',
  later: 'Once you publish this course, only people who have never been enrolled in it can join.',
};

interface Published {
  /** People can join a published course now. */
  published: boolean;
}

type Props = Omit<CatalogProps, 'initial'> &
  Published & {
    /** Null when the page could not read it. */
    initial: CatalogState | null;
  };

/** When a later read fails, the card stays as it was, with any edit that is not saved yet. */
export function CatalogSetting({ initial, ...props }: Props) {
  const [known, setKnown] = useState(initial);
  if (initial !== null && initial !== known) {
    setKnown(initial);
  }
  const shown = initial ?? known;
  return shown ? <Setting {...props} initial={shown} /> : <NotLoaded />;
}

function Setting({ published, ...props }: CatalogProps & Published) {
  const { enabled, saved, status, edit, submit } = useCatalog(props);
  const { card, actions } = useSwitchFocus(enabled !== saved);
  const saving = status === SAVING;
  const unknown = status === UNKNOWN;
  return (
    <PanelCard ref={card} role="group" aria-label="Enrollment">
      <Head>
        <CardTitle>Enrollment</CardTitle>
      </Head>
      <Switch
        label="Let people enroll themselves"
        checked={enabled}
        disabled={saving || unknown || status === REFUSED}
        onChange={edit}
        description={published ? WHO_CAN_JOIN.now : WHO_CAN_JOIN.later}
      />
      {enabled !== saved ? (
        <Below {...actions}>
          <Button type="button" loading={saving} busyLabel="Saving…" onClick={() => void submit()}>
            {unknown ? 'Check again' : 'Save changes'}
          </Button>
          <Button
            type="button"
            variant="tertiary"
            disabled={saving || unknown}
            onClick={() => edit(saved)}
          >
            Cancel
          </Button>
        </Below>
      ) : null}
      <Feedback status={status} />
    </PanelCard>
  );
}
