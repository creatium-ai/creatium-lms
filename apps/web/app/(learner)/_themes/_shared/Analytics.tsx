'use client';

import { useEffect, useRef, useState, type JSX } from 'react';
import type { Learning } from '../../_learning/model';
import { CourseProgress } from './CourseProgress';
import { SkillStanding } from './SkillStanding';
import { useLook } from './look';

interface PickerProps {
  skills: Learning['skills'];
  /** Undefined while all courses are shown. */
  open: string | undefined;
  onPick: (skill: string | undefined) => void;
}

function centerSkill(line: HTMLElement, pill: HTMLElement) {
  if (line.scrollWidth > line.clientWidth) {
    line.scrollLeft = pill.offsetLeft - (line.clientWidth - pill.offsetWidth) / 2;
  }
}

function Picker({ skills, open, onPick }: PickerProps): JSX.Element {
  const { ui } = useLook();
  const pills = useRef<HTMLDivElement>(null);
  // On a phone the choices are one line that scrolls, so bring the open one into view.
  useEffect(() => {
    const line = pills.current;
    const pill = line?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (line && pill) {
      centerSkill(line, pill);
    }
  }, [open]);
  return (
    <div ref={pills} className={ui.pills} role="group" aria-label="Show">
      {[{ id: undefined, title: 'All courses' }, ...skills].map(({ id, title }) => (
        <button
          key={id ?? ''}
          type="button"
          className={ui.pill}
          aria-pressed={id === open}
          onFocus={({ currentTarget }) => {
            // Moving a button under the pointer before release can cancel its click.
            if (pills.current && currentTarget.matches(':focus-visible')) {
              centerSkill(pills.current, currentTarget);
            }
          }}
          onClick={() => onPick(id)}
        >
          {title}
        </button>
      ))}
    </div>
  );
}

interface AnalyticsProps {
  learning: Learning;
  skill?: string;
}

/** All the person's courses together, or one skill of their profile. */
export function Analytics({ learning, skill }: AnalyticsProps): JSX.Element {
  const { analytics: styles, ui, progressTitle } = useLook();
  const { courses, skills } = learning;
  const [picked, setPicked] = useState(skill);
  const open = skills.find(({ id }) => id === picked);
  function pick(id: string | undefined) {
    const address = new URL(window.location.href);
    if (id === undefined) {
      address.searchParams.delete('skill');
    } else {
      address.searchParams.set('skill', id);
    }
    window.history.replaceState(null, '', address);
    setPicked(id);
  }

  return (
    <div className={`${ui.pane} ${styles.analytics}`}>
      <div className={styles.head}>
        <h1 className={ui.title}>{progressTitle}</h1>
        {skills.length === 0 ? null : <Picker skills={skills} open={open?.id} onPick={pick} />}
      </div>
      {open === undefined ? <CourseProgress courses={courses} /> : <SkillStanding skill={open} />}
    </div>
  );
}
