'use client';

import { Button, RadioGroup, Switch } from '@open-lms/maker-ui';
import { styled } from '@mui/material/styles';
import { useLayoutEffect, useRef, useState } from 'react';
import { RetryButton } from '../../../_ui/StateActions';
import { CardTitle, Head, PanelCard } from '../_course/panel-styles';
import { CodeFields } from './CodeFields';
import {
  isLocked,
  useCatalog,
  type CatalogCard,
  type CatalogProps,
  type Status,
} from './use-catalog';

const Who = styled('div')({ display: 'grid', gap: 16, marginTop: 16 });

/** Under the words of the switch: the buttons, or how the last change went. */
const Below = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 12,
  marginTop: 16,
  '&:empty': { display: 'none' },
  '& > p': { margin: 0 },
});

interface Said {
  role: 'alert' | 'status';
  text: string;
  /** It takes the focus, as nothing else on the card can. */
  tabIndex?: -1;
}

const SAID: Readonly<Partial<Record<Status, Said>>> = {
  unknown: {
    role: 'alert',
    text: 'We couldn’t check the saved setting. Check again before editing.',
  },
  refused: { role: 'alert', text: 'You can no longer change this setting.', tabIndex: -1 },
  failed: {
    role: 'alert',
    text: 'The setting hasn’t changed. Try saving again or cancel your edit.',
  },
  saved: { role: 'status', text: 'Enrollment setting saved.' },
  renewed: { role: 'status', text: 'The new code is ready.' },
  not_renewed: { role: 'alert', text: 'We couldn’t make a new code. Try again.' },
};

function Feedback({ status }: { status: Status | null }) {
  const { text, ...said } = (status && SAID[status]) ?? { text: null };
  return <Below>{text ? <p {...said}>{text}</p> : null}</Below>;
}

const WHO = [
  { value: 'anyone', label: 'Anyone' },
  { value: 'code', label: 'With a code' },
];

/** Who can join, and the code when only some can. */
function WhoJoins(card: CatalogCard) {
  const { draft, status, edit } = card;
  return (
    <Who>
      <RadioGroup
        aria-label="Who can enroll"
        orientation="horizontal"
        options={WHO}
        value={draft.byCode ? 'code' : 'anyone'}
        disabled={isLocked(status)}
        onChange={(value) => edit({ byCode: value === 'code' })}
      />
      {draft.byCode ? <CodeFields {...card} /> : null}
    </Who>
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
    initial: CatalogProps['initial'] | null;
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

const ENDS_REQUESTS = 'Anyone who asked to join or waits for a place is taken off the list.';

function Setting({ published, ...props }: CatalogProps & Published) {
  const setting = useCatalog(props);
  const { draft, saved, edited, status, edit, cancel, submit } = setting;
  const isOn = saved.enabled || saved.code !== undefined;
  const whoCanJoin = published ? WHO_CAN_JOIN.now : WHO_CAN_JOIN.later;
  const { card, actions } = useSwitchFocus(edited);
  const saving = status === 'saving';
  const unknown = status === 'unknown';
  return (
    <PanelCard ref={card} role="group" aria-label="Enrollment">
      <Head>
        <CardTitle>Enrollment</CardTitle>
      </Head>
      <Switch
        label="Let people enroll themselves"
        checked={draft.on}
        disabled={isLocked(status)}
        onChange={(on) => edit({ on })}
        description={isOn && !draft.on ? ENDS_REQUESTS : whoCanJoin}
      />
      {draft.on ? <WhoJoins {...setting} /> : null}
      {edited ? (
        <Below {...actions}>
          <Button type="button" loading={saving} busyLabel="Saving…" onClick={() => void submit()}>
            {unknown ? 'Check again' : 'Save changes'}
          </Button>
          <Button type="button" variant="tertiary" disabled={saving || unknown} onClick={cancel}>
            Cancel
          </Button>
        </Below>
      ) : null}
      <Feedback status={status} />
    </PanelCard>
  );
}
