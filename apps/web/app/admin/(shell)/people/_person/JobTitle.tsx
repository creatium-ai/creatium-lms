'use client';
import type { JobRole, PersonJob } from '@open-lms/contracts';
import { Select } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { assignTitle } from '../../organisation/_actions/jobs';
import { usePages } from '../../organisation/_data/usePages';
import { Action } from '../../organisation/_job/styles';
import { useChange } from '../../organisation/_job/useChange';
import { ChangeDialog } from '../../organisation/_parts/ChangeDialog';
import { ListEnd } from '../../organisation/_parts/ListEnd';
import * as L from './layout';
import { Small } from './styles';

interface Props {
  id: string;
  title: PersonJob['title'];
  clearOnly: boolean;
  close: () => void;
}
function ChooseTitle({ id, title: current, clearOnly, close }: Props) {
  // What the admin saw when this opened. A later answer must not hide someone else's change.
  const [title] = useState(current);
  const router = useRouter();
  const [value, pick] = useState(title?.id ?? 'none');
  const change = useChange();
  const pages = usePages<JobRole>(clearOnly ? null : { view: 'jobs' });
  const rows = pages.items.filter((job) => job.manual && job.id !== title?.id);
  const options = [
    { value: 'none', label: 'None' },
    ...(title ? [title, ...rows] : rows).map((job) => ({ value: job.id, label: job.name })),
  ];
  const save = () =>
    change.run(
      () => assignTitle(id, clearOnly || value === 'none' ? null : value, title?.id ?? null),
      () => {
        close();
        router.refresh();
      },
    );
  return (
    <ChangeDialog
      title="Change job title"
      submitLabel="Save"
      notReady={value === (title?.id ?? 'none')}
      change={change}
      onSubmit={() => void save()}
      onClose={close}
    >
      <Select
        label="Job title"
        value={value}
        options={options}
        onChange={pick}
        disabled={change.busy}
      />
      <ListEnd pages={pages} moreLabel="Show more job titles" />
    </ChangeDialog>
  );
}

export type JobView = PersonJob | 'error';
interface TitleProps {
  id: string;
  job: JobView;
  manage: boolean;
  clearOnly: boolean;
}
function canClear(job: JobView, manage: boolean) {
  return manage && job !== 'error' && job.title?.manual;
}
export function JobTitle({ id, job, manage, clearOnly }: TitleProps) {
  const [open, show] = useState(false);
  if (clearOnly && !canClear(job, manage)) {
    return null;
  }
  if (job === 'error') {
    return <Small role="alert">Could not load job title or skills.</Small>;
  }
  const { title } = job;
  return (
    <L.SideBlock>
      <L.SideTitle>Job title</L.SideTitle>
      <L.BlockHead>
        <Small>{title?.name ?? 'None'}</Small>
        {title?.manual === false ? (
          <Small>Synced</Small>
        ) : (
          manage && (
            <Action variant="tertiary" onClick={() => show(true)}>
              Change
            </Action>
          )
        )}
      </L.BlockHead>
      {open && <ChooseTitle {...{ id, title, clearOnly }} close={() => show(false)} />}
    </L.SideBlock>
  );
}
