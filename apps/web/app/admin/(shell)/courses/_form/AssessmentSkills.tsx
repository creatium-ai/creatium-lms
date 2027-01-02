'use client';

import type { Skill } from '@open-lms/contracts';
import { useEffect, useState } from 'react';
import { assessmentSkills } from './assessment-skills';
import { SkillPicker } from './SkillPicker';

interface Props {
  skillIds?: string[];
  disabled?: boolean;
  onChange: (ids: string[]) => void;
}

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

export function AssessmentSkills(props: Props) {
  return (
    <SkillPicker
      {...props}
      {...useSkills()}
      label="Skills it checks"
      hint="A score this tool sends sets the learner's level."
    />
  );
}
