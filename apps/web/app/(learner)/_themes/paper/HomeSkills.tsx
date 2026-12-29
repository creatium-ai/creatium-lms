import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { LEVEL_LABELS, levelOf, type Skill } from '../../_home/model';
import { TOP_LEVEL } from '../../_learning/model';
import { CardPages } from './CardPages';
import cards from './home-cards.module.css';
import styles from './home.module.css';

/** The score, or the level of the profile while there is no score. */
function standingOf({ score, standing }: Skill): string {
  const level = standing?.level ?? null;
  if (score !== null) {
    return `${score}%`;
  }
  return level === null ? 'No score yet' : `Level ${level} of ${TOP_LEVEL}`;
}

function PulseIcon(): JSX.Element {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 12h4l3-8 4 16 3-8h4" />
    </svg>
  );
}

/** All of the card opens what helps with the skill; the small button opens its figures. */
function SkillCard({ skill }: { skill: Skill }): JSX.Element {
  const level = levelOf(skill);
  return (
    <li className={`${cards.card} ${cards.skill}`}>
      <h3>
        <ShellLink href={skill.href}>{skill.title}</ShellLink>
      </h3>
      <div className={cards.low}>
        <p>
          {standingOf(skill)}
          {level === null ? null : <small>{LEVEL_LABELS[level]}</small>}
        </p>
        <ShellLink
          className={cards.analytics}
          href={`/analytics?skill=${skill.id}`}
          aria-label={`Analytics for ${skill.title}`}
        >
          <PulseIcon />
        </ShellLink>
      </div>
    </li>
  );
}

/** Below the course, so what to do next stays the first thing on the page. */
export function HomeSkills({ skills }: { skills: readonly Skill[] }): JSX.Element {
  return (
    <section className={styles.skills} aria-labelledby="home-skills">
      <h2 id="home-skills">Your skills</h2>
      <CardPages
        label="Your skills"
        cards={skills.map((skill) => (
          <SkillCard key={skill.id} skill={skill} />
        ))}
      />
    </section>
  );
}
