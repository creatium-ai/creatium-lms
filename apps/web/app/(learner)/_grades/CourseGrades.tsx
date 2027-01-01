'use client';

import { styled } from '@mui/material/styles';
import type { MyCourseGrades } from '@open-lms/contracts';
import { useId, type JSX } from 'react';
import {
  categoryLines,
  GRADES_COPY,
  gradeText,
  lessonLines,
  lineText,
  passTexts,
  shareTexts,
  type CategoryLine,
  type LessonLine,
} from '../../_grades/words';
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

const Pass = styled('p')({ margin: '10px 0 0', fontSize: 16, lineHeight: '24px' });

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
  '& > li[data-category]': { fontWeight: 600 },
  '& small, & [data-none]': { fontWeight: 400 },
  '& [data-none]': { color: 'var(--ink-soft)' },
});

export interface CourseGradesProps {
  grades: Extract<MyCourseGrades, { enabled: true }>;
}

interface LineProps {
  title: string;
  share: string;
  says: string;
  /** There is no score to show. */
  isNone: boolean;
  isCorrected?: boolean;
  isCategory?: boolean;
}

const Line = (props: LineProps): JSX.Element => {
  const { title, share, says, isNone, isCorrected, isCategory } = props;
  return (
    <li data-category={isCategory || undefined}>
      <span>
        {title}
        <small>{isCorrected ? `${share}. ${GRADES_COPY.corrected}` : share}</small>
      </span>
      <span data-none={isNone || undefined}>{says}</span>
    </li>
  );
};

type Counted = LessonLine & { share: string; categoryId?: string };

const LessonLines = ({ lessons }: { lessons: readonly Counted[] }): JSX.Element => (
  <>
    {lessons.map(({ share, ...line }) => (
      <Line
        key={line.id}
        title={line.title}
        share={share}
        says={(line.score?.corrected && line.score.amount) || lineText(line)}
        isNone={line.score === null}
        isCorrected={line.score?.corrected}
      />
    ))}
  </>
);

const CategoryLines = ({ category, lessons }: { category: CategoryLine; lessons: Counted[] }) => (
  <>
    <Line
      title={category.name}
      share={category.share}
      says={category.grade ?? GRADES_COPY.none}
      isNone={category.grade === null}
      isCategory
    />
    <LessonLines lessons={lessons} />
  </>
);

/** The lessons as the grade counts them, each with its category once the course has any. */
function countedOf(grades: CourseGradesProps['grades']): Counted[] {
  const { lessons, categories } = grades;
  const shares = shareTexts(lessons, categories);
  return lessonLines(lessons, grades).map((line, index) => ({
    ...line,
    share: shares[index] ?? '',
    categoryId: lessons[index]?.categoryId,
  }));
}

/** The learner's own score in each lesson, what it counts, and the grade that comes of it. */
export function CourseGrades({ grades }: CourseGradesProps): JSX.Element | null {
  const id = useId();
  const { lessons, grade, categories, levels } = grades;
  if (lessons.length === 0) {
    return null;
  }
  const counted = countedOf(grades);
  const pass = passTexts(grades);
  return (
    <Root aria-labelledby={id}>
      <Head>
        <h2 id={id}>Grades</h2>
        <p>
          {GRADES_COPY.grade}: <b>{gradeText(grade, levels) ?? GRADES_COPY.none}</b>
        </p>
      </Head>
      {pass.length > 0 ? <Pass>{pass.join(' ')}</Pass> : null}
      <Lines>
        {categoryLines(lessons, grade, categories).map((category) => (
          <CategoryLines
            key={category.id}
            category={category}
            lessons={counted.filter(({ categoryId }) => categoryId === category.id)}
          />
        ))}
        <LessonLines lessons={counted.filter(({ categoryId }) => categoryId === undefined)} />
      </Lines>
    </Root>
  );
}
