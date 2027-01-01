'use client';

import { Button, RadioGroup, Switch } from '@open-lms/maker-ui';
import { styled } from '@mui/material/styles';
import { useLayoutEffect, useRef } from 'react';
import { CardTitle, Head, PanelCard } from '../_course/panel-styles';
import { CodeFields } from './CodeFields';
import { useCatalog, type CatalogCard, type CatalogProps, type Status } from './use-catalog';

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

const SAID: Readonly<Partial<Record<Status, { role: 'alert' | 'status'; text: string }>>> = {
  unknown: {
    role: 'alert',
    text: 'We couldn’t check the saved setting. Check again before editing.',
  },
  failed: {
    role: 'alert',
    text: 'The setting hasn’t changed. Try saving again or cancel your edit.',
  },
  saved: { role: 'status', text: 'Enrollment setting saved.' },
  renewed: { role: 'status', text: 'The new code is ready.' },
  not_renewed: { role: 'alert', text: 'We couldn’t make a new code. Try again.' },
};

function Feedback({ status }: { status: Status | null }) {
  const said = status && SAID[status];
  return <Below>{said ? <p role={said.role}>{said.text}</p> : null}</Below>;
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
        disabled={status === 'saving' || status === 'unknown'}
        onChange={(value) => edit({ byCode: value === 'code' })}
      />
      {draft.byCode ? <CodeFields {...card} /> : null}
    </Who>
  );
}

function useSwitchFocus(editing: boolean) {
  const card = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  // Before the page is painted: the button that had the focus is gone by then.
  useLayoutEffect(() => {
    if (!editing && focused.current) {
      focused.current = false;
      card.current?.querySelector<HTMLElement>('[role="switch"]')?.focus();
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

export function CatalogSetting(props: CatalogProps) {
  const setting = useCatalog(props);
  const { draft, edited, status, edit, cancel, submit } = setting;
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
        disabled={saving || unknown}
        onChange={(on) => edit({ on })}
        description="Once you publish this course, only people who have never been enrolled in it can join."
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
