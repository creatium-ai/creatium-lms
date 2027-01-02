'use client';

import { ClockIcon } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { CAN_JOIN, SEE_COURSES } from '../../_courses/no-courses';
import { MY_COURSES_PATH } from '../../_ui/routes';
import { SECTION_ICONS } from './section-icons';
import { HaveCode } from './JoinCode';
import { useLook } from './look';

const ICON_SIZE = 28;

/** The same drawing as in the menu of a phone. */
function SectionIcon({ of }: { of: 'courses' | 'community' }): JSX.Element {
  return (
    <svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 24 24" aria-hidden="true">
      <path d={SECTION_ICONS[of]} />
    </svg>
  );
}

interface EmptyCardProps {
  icon: 'courses' | 'community' | 'clock';
  title: string;
  text?: string;
  /** The heading's level: 1 where the card is the whole page and nothing else names it. */
  level?: 1 | 2;
  /** What to do about it, such as a button. */
  children?: ReactNode;
}

/** A page or a list with nothing in it: a small card in the middle that says why. */
export function EmptyCard({ icon, title, text, level = 2, children }: EmptyCardProps): JSX.Element {
  const { emptyCard: styles } = useLook();
  const Title = `h${level}` as const;
  return (
    <div className={styles.card}>
      <span className={styles.icon}>
        {icon === 'clock' ? (
          <ClockIcon size={ICON_SIZE} strokeWidth={1.5} />
        ) : (
          <SectionIcon of={icon} />
        )}
      </span>
      <Title>{title}</Title>
      {text === undefined ? null : <p>{text}</p>}
      {children}
    </div>
  );
}

export function NoCourses({ hasOffers = false }: { hasOffers?: boolean }): JSX.Element {
  const { ui } = useLook();
  return (
    <EmptyCard
      icon="courses"
      title="No courses yet"
      text={hasOffers ? CAN_JOIN : 'When someone enrolls you in a course, it shows here.'}
    >
      {hasOffers ? (
        <ShellLink href={MY_COURSES_PATH} className={ui.button}>
          {SEE_COURSES}
        </ShellLink>
      ) : null}
      <HaveCode className={ui.button} />
    </EmptyCard>
  );
}
