'use client';

import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { LEVEL_LABELS, levelOf, type Skill } from '../../_home/model';
import { TOP_LEVEL } from '../../_learning/model';
import { useCardTitle } from '../../_ui/useCardTitle';
import styles from './home.module.css';
import { Score } from './Score';

/** The score, or the level of the profile while there is no score. */
function SkillScore({ score, standing }: Pick<Skill, 'score' | 'standing'>): JSX.Element {
  const level = standing?.level ?? null;
  if (score !== null || level === null) {
    return <Score score={score} none="No score yet" />;
  }
  return (
    <p className={styles.score}>
      <span className={styles.hidden}>Level </span>
      {level}
      <small>/{TOP_LEVEL}</small>
    </p>
  );
}

function PulseIcon(): JSX.Element {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 12h4l3-8 4 16 3-8h4" />
    </svg>
  );
}

/** A skill: its title, how far the person is, and what to do about it. */
export function SkillCard({ skill }: { skill: Skill }): JSX.Element {
  const level = levelOf(skill);
  const name = useCardTitle<HTMLHeadingElement>(skill.title);
  return (
    <li className={styles.card}>
      {name.onTitle(<h2 {...name.title}>{skill.title}</h2>)}
      {level === null ? null : (
        <span
          className={styles.dot}
          data-level={level}
          role="img"
          aria-label={LEVEL_LABELS[level]}
        />
      )}
      <SkillScore score={skill.score} standing={skill.standing} />
      <div className={styles.actions}>
        {name.onLink(
          <ShellLink
            className={styles.upskill}
            href={skill.href}
            aria-label={`Upskill in ${skill.title}`}
          >
            Upskill
          </ShellLink>,
        )}
        {name.onLink(
          <ShellLink
            className={styles.analytics}
            href={`/analytics?skill=${skill.id}`}
            aria-label={`Analytics for ${skill.title}`}
          >
            <PulseIcon />
          </ShellLink>,
        )}
      </div>
    </li>
  );
}
