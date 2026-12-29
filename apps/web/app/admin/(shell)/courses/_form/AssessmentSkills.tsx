'use client';

import { styled } from '@mui/material/styles';
import { SKILL_IDS_MAX, type Skill } from '@open-lms/contracts';
import { Button, CloseIcon, SearchSelect } from '@open-lms/maker-ui';
import { useEffect, useId, useState } from 'react';
import { assessmentSkills } from './assessment-skills';
import { Chip, Chips, Group } from './category-styles';

interface Props {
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

function useSkills() {
  const [skills, setSkills] = useState<Skill[] | null>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    const receive = (result: Skill[] | null) => {
      if (active) {
        setSkills(result);
      }
    };
    void assessmentSkills().then(receive, () => receive(null));
    return () => {
      active = false;
    };
  }, [attempt]);
  return { skills, retry: () => retry(attempt + 1) };
}

function Selected({
  skillIds = [],
  disabled,
  onChange,
  names,
  trigger,
}: Props & {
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

function labelFor(skills: Skill[] | null | undefined) {
  return {
    placeholder: skills === undefined ? 'Loading skills' : 'Add skill',
    emptyText: skills?.length ? 'No matches' : 'No skills yet',
    error: skills === null ? 'Could not load skills.' : undefined,
  };
}

function hintFor(full: boolean) {
  return full
    ? `Choose up to ${SKILL_IDS_MAX} skills.`
    : 'Only scores sent directly by an LTI tool update skill levels.';
}

export function AssessmentSkills(props: Props) {
  const trigger = useId();
  const { skillIds = [], disabled, onChange } = props;
  const { skills, retry } = useSkills();
  const options = (skills ?? [])
    .filter(({ id }) => !skillIds.includes(id))
    .map(({ id, name }) => ({ value: id, label: name }));
  const full = skillIds.length >= SKILL_IDS_MAX;
  const names = skills && new Map(skills.map((s) => [s.id, s.name]));
  return (
    <Group>
      <SearchSelect
        id={trigger}
        label="Skills it checks"
        hint={hintFor(full)}
        searchLabel="Search skills"
        {...labelFor(skills)}
        options={options}
        disabled={disabled || !skills}
        readOnly={full}
        value={null}
        onChange={(id) => onChange([...skillIds, id].sort())}
      />
      {skills === null && (
        <Button variant="tertiary" disabled={disabled} onClick={retry}>
          Try again
        </Button>
      )}
      {names && skillIds.length > 0 && <Selected {...props} names={names} trigger={trigger} />}
    </Group>
  );
}
