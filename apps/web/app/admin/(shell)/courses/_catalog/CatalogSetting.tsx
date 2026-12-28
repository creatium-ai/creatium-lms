'use client';

import { styled } from '@mui/material/styles';
import { Button, Switch } from '@open-lms/maker-ui';
import { useState } from 'react';
import { PanelCard } from '../_course/panel-styles';
import type { CatalogEdit } from '@open-lms/contracts';

const Card = styled(PanelCard)(({ theme }) => ({
  '&&': {
    padding: theme.maker.space.lg,
    borderRadius: theme.maker.corner.container,
    boxShadow: 'none',
  },
  '& p': { ...theme.typography.bodySm, marginBottom: 0 },
  '& [role="alert"]': { color: theme.maker.status.error.fg },
}));
const Controls = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.maker.space.xs,
  flexWrap: 'wrap',
  marginTop: theme.maker.space.md,
}));

interface Props {
  courseId: string;
  initial: boolean;
  read: (id: string) => Promise<boolean | null>;
  save: (id: string, change: CatalogEdit) => Promise<boolean>;
}

function useCatalog({ courseId, initial, save, read }: Props) {
  const [enabled, setEnabled] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [status, setStatus] = useState<'saving' | 'saved' | 'failed' | 'unknown' | null>(null);
  const edit = (value: boolean) => {
    setStatus(null);
    setEnabled(value);
  };
  const submit = async () => {
    if (status === 'saving' || saved === enabled) {
      return;
    }
    setStatus('saving');
    const confirmed =
      status !== 'unknown' && (await save(courseId, { enabled, was: saved }).catch(() => false));
    const current = confirmed ? enabled : await read(courseId).catch(() => null);
    if (current === null) {
      setStatus('unknown');
      return;
    }
    setSaved(current);
    setStatus(current === enabled ? 'saved' : 'failed');
  };
  return { enabled, saved, status, edit, submit };
}

export function CatalogSetting(props: Props) {
  const { enabled, saved, status, edit, submit } = useCatalog(props);
  const saving = status === 'saving';
  const unknown = status === 'unknown';
  return (
    <Card role="group" aria-label="Course catalog">
      <Switch
        label="Show in the catalog"
        checked={enabled}
        disabled={saving || unknown}
        onChange={edit}
        description="Anyone in your organization can enroll when this course is published."
      />
      {enabled !== saved ? (
        <Controls>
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
        </Controls>
      ) : null}
      {unknown ? (
        <p role="alert">We couldn’t check the saved setting. Check again before editing.</p>
      ) : null}
      {status === 'failed' ? (
        <p role="alert">The setting hasn’t changed. Try saving again or cancel your edit.</p>
      ) : null}
      {status === 'saved' ? <p role="status">Catalog setting saved.</p> : null}
    </Card>
  );
}
