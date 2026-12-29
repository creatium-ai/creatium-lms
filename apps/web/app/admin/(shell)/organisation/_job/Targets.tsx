import { JOB_TARGET_LIMIT, type JobDetail, type Skill } from '@open-lms/contracts';
import { CloseIcon, PlusIcon, Select } from '@open-lms/maker-ui';
import { useState } from 'react';
import { TouchButton } from '../../../_ui/TouchButton';
import * as L from '../../people/_person/layout';
import { Small } from '../../people/_person/styles';
import { usePages } from '../_data/usePages';
import { ChangeDialog } from '../_parts/ChangeDialog';
import { ListEnd } from '../_parts/ListEnd';
import { Action, Panel, SkillRow, Scale, Remove, LEVELS } from './styles';

type Rows = JobDetail['targets'];
interface Props {
  rows: Rows;
  change: (rows: Rows) => void;
  busy: boolean;
}
interface Picker {
  rows: Rows;
  add: (skill: Skill) => void;
  close: () => void;
}
function SkillPicker({ rows, add, close }: Picker) {
  const pages = usePages<Skill>({ view: 'skills' });
  const available = pages.items.filter((skill) => !rows.some((row) => row.skillId === skill.id));
  const [id, pick] = useState<string>();
  const skill = available.find((row) => row.id === id);
  return (
    <ChangeDialog
      title="Add skill"
      submitLabel="Add"
      change={{ busy: false, error: null }}
      notReady={!skill}
      onSubmit={() => skill && add(skill)}
      onClose={close}
    >
      <Select
        label="Skill"
        value={id ?? null}
        onChange={pick}
        options={available.map((row) => ({ label: row.name, value: row.id }))}
      />
      {!available.length && pages.status === 'loaded' && !pages.hasMore && (
        <Small>No more skills.</Small>
      )}
      <ListEnd pages={pages} moreLabel="Show more skills" />
    </ChangeDialog>
  );
}

function Level({
  row,
  busy,
  set,
}: {
  row: Rows[number];
  busy: boolean;
  set: (level: number) => void;
}) {
  return (
    <Scale role="radiogroup" aria-label={row.name}>
      {LEVELS.map((n) => (
        <label key={n} data-filled={n <= row.targetLevel || undefined}>
          <input
            type="radio"
            name={row.skillId}
            value={n}
            checked={n === row.targetLevel}
            aria-label={row.name + ', level ' + n}
            disabled={busy}
            onChange={() => set(n)}
          />
          {n}
        </label>
      ))}
    </Scale>
  );
}

interface TargetList extends Props {
  limited: boolean;
  more: (() => Promise<void>) | null;
}

export function Targets({ rows, change, busy, limited, more }: TargetList) {
  const [open, show] = useState(false);
  const add = (skill: Skill) => {
    change([...rows, { skillId: skill.id, name: skill.name, targetLevel: 1 }]);
    show(false);
  };
  return (
    <Panel>
      <L.BlockHead>
        <L.SideTitle>Skills needed</L.SideTitle>
        <TouchButton
          variant="tertiary"
          edge="end"
          startIcon={<PlusIcon size={16} />}
          disabled={limited || busy || rows.length >= JOB_TARGET_LIMIT}
          onClick={() => show(true)}
        >
          Add skill
        </TouchButton>
      </L.BlockHead>
      {limited && <Small>You can change up to {JOB_TARGET_LIMIT} skills here.</Small>}
      {!rows.length && <Small>None yet</Small>}
      {rows.map((row) => (
        <TargetRow key={row.skillId} {...{ row, rows, change }} busy={limited || busy} />
      ))}
      {more && (
        <Action variant="tertiary" loading={busy} onClick={() => void more()}>
          Show more skills
        </Action>
      )}
      {open && <SkillPicker rows={rows} add={add} close={() => show(false)} />}
    </Panel>
  );
}
function TargetRow({ row, rows, change, busy }: Props & { row: Rows[number] }) {
  return (
    <SkillRow>
      <strong>{row.name}</strong>
      <Level
        row={row}
        busy={busy}
        set={(targetLevel) =>
          change(rows.map((item) => (item === row ? { ...row, targetLevel } : item)))
        }
      />
      <Remove
        variant="tertiary"
        disabled={busy}
        aria-label={'Remove ' + row.name}
        onClick={() => change(rows.filter((item) => item !== row))}
      >
        <CloseIcon size={16} />
      </Remove>
    </SkillRow>
  );
}
