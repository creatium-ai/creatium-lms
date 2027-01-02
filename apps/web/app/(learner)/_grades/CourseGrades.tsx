'use client';

import { styled } from '@mui/material/styles';
import type { MyCourseGrades } from '@open-lms/contracts';
import { useId, type JSX } from 'react';
import { GRADES_COPY, gradeText, lessonLines, shareTexts } from '../../_grades/words';
import { scoreText } from '../../admin/(shell)/courses/_scores/score-words';
import { TEAL } from '../_course/tones';

const FROM_TABLET = '@media (width >= 700px)';
const EDGE = '1px solid var(--line)';

/** Glass of the theme, as its other cards, and as wide as the course it stands under. */
export const Root = styled('section')({
  boxSizing: 'border-box',
  width: 'min(100%, var(--course-width, 1200px))',
  minWidth: 0,
  marginTop: 28,
  padding: 18,
  color: 'var(--ink)',
  background: 'var(--under-course, var(--glass))',
  backdropFilter: 'var(--under-course-blur, none)',
  border: '1px solid var(--glass-edge)',
  borderRadius: 'var(--corner)',
  fontVariantNumeric: 'tabular-nums',
  [FROM_TABLET]: { padding: '26px 28px' },
});

export const Head = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: '4px 20px',
  '& h2': {
    margin: 0,
    color: TEAL,
    fontSize: 20,
    fontWeight: 500,
    lineHeight: '26px',
    letterSpacing: '-0.025em',
  },
  '& p': { margin: 0, fontSize: 16, lineHeight: '24px' },
  '& b': { fontWeight: 600 },
});

const Lines = styled('ul')({
  margin: '10px 0 0',
  padding: 0,
  listStyle: 'none',
  '& > li': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 20,
    minHeight: 60,
    padding: '8px 0',
    borderTop: EDGE,
    fontSize: 16,
    lineHeight: '22px',
  },
  '& > li > span': { minWidth: 0, overflowWrap: 'anywhere' },
  '& > li > span:last-child': { flex: 'none', maxWidth: '45%', textAlign: 'end' },
  '& small': {
    display: 'block',
    color: 'var(--ink-soft)',
    fontSize: 14,
    lineHeight: '20px',
  },
  '& [data-none]': { color: 'var(--ink-soft)' },
});

export interface CourseGradesProps {
  grades: Extract<MyCourseGrades, { enabled: true }>;
}

/** The learner's own score in each lesson, what it counts, and the grade that comes of it. */
export function CourseGrades({ grades }: CourseGradesProps): JSX.Element | null {
  const id = useId();
  const { lessons, scores, grade } = grades;
  if (lessons.length === 0) {
    return null;
  }
  const shares = shareTexts(lessons.map(({ weight }) => weight));
  return (
    <Root aria-labelledby={id}>
      <Head>
        <h2 id={id}>Grades</h2>
        <p>
          {GRADES_COPY.grade}: <b>{gradeText(grade) ?? GRADES_COPY.none}</b>
        </p>
      </Head>
      <Lines>
        {lessonLines(lessons, scores).map((line, index) => (
          <li key={line.id}>
            <span>
              {line.title}
              <small>{shares[index]}</small>
            </span>
            <span data-none={line.score === null || undefined}>
              {line.score ? scoreText(line.score) : GRADES_COPY.none}
            </span>
          </li>
        ))}
      </Lines>
    </Root>
  );
}
