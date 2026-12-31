'use client';

import { Button, Switch } from '@open-lms/maker-ui';
import { styled } from '@mui/material/styles';
import { useLayoutEffect, useRef, useState } from 'react';
import { CardTitle, Head, PanelCard } from '../_course/panel-styles';
import type { CatalogEdit } from '@open-lms/contracts';

/** Under the words of the switch: the buttons, or how the last change went. */
const Below = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 12,
  marginTop: 16,
  '&:empty': { display: 'none' },
  '& > p': { margin: 0 },
});

const SAVING = 'saving';
const SAVED = 'saved';
const FAILED = 'failed';
const UNKNOWN = 'unknown';
type Status = typeof SAVING | typeof SAVED | typeof FAILED | typeof UNKNOWN;

interface Props {
  courseId: string;
  initial: boolean;
  read: (id: string) => Promise<boolean | null>;
  save: (id: string, change: CatalogEdit) => Promise<boolean>;
}

function useCatalog({ courseId, initial, save, read }: Props) {
  const [enabled, setEnabled] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [status, setStatus] = useState<Status | null>(null);
  const [onPage, setOnPage] = useState(initial);
  // Someone else may have changed it. An edit that is not saved yet stays, and Cancel goes back
  // to what is saved now. A save on its way reads the outcome itself.
  if (initial !== onPage) {
    setOnPage(initial);
    if (status !== SAVING) {
      setSaved(initial);
      setEnabled(enabled === saved ? initial : enabled);
      setStatus(status === SAVED ? status : null);
    }
  }
  const edit = (value: boolean) => {
    setStatus(null);
    setEnabled(value);
  };
  const submit = async () => {
    if (status === SAVING || saved === enabled) {
      return;
    }
    setStatus(SAVING);
    const confirmed =
      status !== UNKNOWN && (await save(courseId, { enabled, was: saved }).catch(() => false));
    const current = confirmed ? enabled : await read(courseId).catch(() => null);
    if (current === null) {
      setStatus(UNKNOWN);
      return;
    }
    setSaved(current);
    setStatus(current === enabled ? SAVED : FAILED);
  };
  return { enabled, saved, status, edit, submit };
}

function Feedback({ status }: { status: Status | null }) {
  return (
    <Below>
      {status === UNKNOWN ? (
        <p role="alert">We couldn’t check the saved setting. Check again before editing.</p>
      ) : null}
      {status === FAILED ? (
        <p role="alert">The setting hasn’t changed. Try saving again or cancel your edit.</p>
      ) : null}
      {status === SAVED ? <p role="status">Enrollment setting saved.</p> : null}
    </Below>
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

export function CatalogSetting(props: Props) {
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
        disabled={saving || unknown}
        onChange={edit}
        description="Once you publish this course, only people who have never been enrolled in it can join."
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
