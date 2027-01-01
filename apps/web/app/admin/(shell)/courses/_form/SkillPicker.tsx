'use client';

import { styled } from '@mui/material/styles';
import { SKILL_IDS_MAX, type Skill } from '@open-lms/contracts';
import { Button, CloseIcon, SearchSelect } from '@open-lms/maker-ui';
import { useId } from 'react';
import { Chip, Chips, Group } from './category-styles';

export type SkillChoice = Pick<Skill, 'id' | 'name'>;

interface Props {
  label: string;
  /** What choosing a skill does. */
  hint: string;
  /** Every skill of the company. Left out while they load, null when they could not be read. */
  skills?: readonly SkillChoice[] | null;
  retry?: () => void;
  skillIds?: string[];
  disabled?: boolean;
  onChange: (ids: string[]) => void;
}

const Remove = styled(Chip)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  background: theme.maker.surface.inset,
  color: theme.maker.text.link,
  border: 0,
  '& svg': { flexShrink: 0 },
}));

function Selected({
  skillIds = [],
  disabled,
  onChange,
  names,
  trigger,
}: Pick<Props, 'skillIds' | 'disabled' | 'onChange'> & {
  names: Map<string, string>;
  trigger: string;
}) {
  const remove = (id: string) => {
    onChange(skillIds.filter((other) => other !== id));
    document.getElementById(trigger)?.focus();
  };
  return (
    <Chips aria-live="polite">
      {skillIds.map((id) => {
        const name = names.get(id) ?? 'Unavailable skill';
        return (
          <Remove
            key={id}
            type="button"
            aria-label={'Remove ' + name}
            disabled={disabled}
            onClick={() => remove(id)}
          >
            {name}
            <CloseIcon size={14} />
          </Remove>
        );
      })}
    </Chips>
  );
}

function labelFor(skills: Props['skills']) {
  return {
    placeholder: skills === undefined ? 'Loading skills' : 'Add skill',
    emptyText: skills?.length ? 'No matches' : 'No skills yet',
    error: skills === null ? 'Could not load skills.' : undefined,
  };
}

/** Any number of the company's skills, each with a way to take it out again. */
export function SkillPicker(props: Props) {
  const trigger = useId();
  const { skillIds = [], disabled, onChange, skills, retry } = props;
  const options = (skills ?? [])
    .filter(({ id }) => !skillIds.includes(id))
    .map(({ id, name }) => ({ value: id, label: name }));
  const full = skillIds.length >= SKILL_IDS_MAX;
  const names = skills && new Map(skills.map((s) => [s.id, s.name]));
  return (
    <Group>
      <SearchSelect
        id={trigger}
        label={props.label}
        hint={full ? `Choose up to ${SKILL_IDS_MAX} skills.` : props.hint}
        searchLabel="Search skills"
        {...labelFor(skills)}
        options={options}
        disabled={disabled || !skills}
        readOnly={full}
        value={null}
        onChange={(id) => onChange([...skillIds, id].sort())}
      />
      {skills === null && retry && (
        <Button variant="tertiary" disabled={disabled} onClick={retry}>
          Try again
        </Button>
      )}
      {names && skillIds.length > 0 && <Selected {...props} names={names} trigger={trigger} />}
    </Group>
  );
}
