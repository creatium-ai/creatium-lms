import { eq } from 'drizzle-orm';
import { saveCourseGrading } from '../courses/course-grades.js';
import { type GradeExtras } from '../courses/graded-lessons.js';
import { judgeGradesWith } from '../courses/items/pass-grade.js';
import { recordLtiScore, type ScoreRecord } from '../lti/scores.js';
import { courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { scoreFor, seedToolLessons, startedLesson, type ToolLessons } from './lti-lesson-seeds.js';
import { type TestDb } from './test-db.js';

/** Stands in for the API, which works grades out: the plain average, once every lesson has a score. */
export const judgeByAverage = (): void =>
  judgeGradesWith(({ lessons, passPercent = 0 }, results) => {
    const final = results.flatMap(({ lti, handIn, corrected }) => {
      const given = handIn?.decision === 'accept' ? handIn.score : null;
      const isGraded = lti?.gradingProgress === 'FullyGraded';
      const reported = isGraded ? ((lti.scoreGiven ?? 0) * 100) / (lti.scoreMaximum ?? 1) : given;
      const said = corrected ?? reported;
      return said === null ? [] : said / 100;
    });
    const all = final.reduce((sum, score) => sum + score, 0);
    return final.length === lessons.length && (all / lessons.length) * 100 >= passPercent;
  });

export interface Graded {
  who: ToolLessons;
  /** Sends a score for a lesson, by its place in the course. */
  score: (lesson: number, given: number, changes?: Partial<ScoreRecord>) => Promise<string>;
  /** Opens both lessons again, as in a new round. */
  openAgain: () => Promise<void>;
  /** Puts these rules in the place of the last ones. */
  rules: (extras: GradeExtras) => ReturnType<typeof saveCourseGrading>;
}

/** Someone who opened both lessons of a course that gives a grade, with this pass grade. */
export async function seedGraded(
  db: TestDb,
  organisationId: string,
  passPercent?: number,
): Promise<Graded> {
  const who = await seedToolLessons(db, organisationId);
  const open = async () => [
    await startedLesson(db, who, who.items[0]),
    await startedLesson(db, who, who.items[1]),
  ];
  let opened = await open();
  const { courseId } = who;
  await db
    .update(courses)
    .set({ gradesEnabled: true, gradePassPercent: passPercent ?? null })
    .where(eq(courses.id, courseId));
  const weights = who.items.map((itemId) => ({ itemId, weight: 1 }));
  let was: GradeExtras = passPercent === undefined ? {} : { passPercent };
  let sent = Date.now();
  return {
    who,
    score: (lesson, scoreGiven, changes) => {
      sent += 1;
      const timestamp = new Date(sent).toISOString();
      const record = scoreFor(opened[lesson], { scoreGiven, timestamp, ...changes });
      return recordLtiScore(db as Database, who, record);
    },
    openAgain: async () => {
      opened = await open();
      // A score from before this is of the round before.
      sent = Date.now();
    },
    rules: async (extras) => {
      const saved = await saveCourseGrading(
        db,
        { organisationId, id: null, requestId: null },
        {
          courseId,
          was: { enabled: true, weights, ...was },
          settings: { enabled: true, weights, ...extras },
        },
      );
      was = extras;
      return saved;
    },
  };
}
