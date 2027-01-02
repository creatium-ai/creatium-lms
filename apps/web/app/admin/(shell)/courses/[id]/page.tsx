import type { Course } from '../../../../_api/course-shape';
import { openAddress } from '../../../../_lms/address';
import { adminPage, adminTitle } from '../../../_guard/admin-page';
import { loadAnnouncementsCard } from '../_announcements/load';
import { loadCatalogCard } from '../_catalog/load';
import { loadAssigned } from '../_assigned/load';
import { abilitiesOf, type Abilities } from '../_course/abilities';
import { loadCertificateCard } from '../_certificates/load';
import { loadAssistants } from '../_course/assistants';
import { CourseScreen, type Mark } from '../_course/CourseScreen';
import { loadCountsOf } from '../_course/draft-counts';
import { loadCourseView } from '../_course/load';
import { courseName } from '../_course/title';
import { loadDiscussionCard } from '../_discussion/load';
import { loadEntries } from '../_entries/load';
import { loadFeedback } from '../_feedback/load';
import { loadGlossaryCard } from '../_glossary/load';
import { loadGradesCard } from '../_grades/load';
import { ComingPicture } from '../_cover/ComingPicture';
import { isPictureComing } from '../_cover/load-making';
import { hasAssignment, loadHandIns } from '../_hand-ins/load';
import { amongOf, statusOf } from '../_learners/learner-filter';
import { FullCourse } from '../_joining/FullCourse';
import { loadJoining } from '../_joining/load';
import { loadLearners } from '../_learners/load';
import type { AddressParams } from '../_list/list-state';
import { loadMayRead } from '../_mayread/load';
import { loadModules, type ModulesView } from '../_modules/load';
import { hasSession, loadSessions } from '../_sessions/load';
import { SessionsSection } from '../_sessions/SessionsSection';
import { loadRemoved } from '../_removed/load';
import { loadSkillsCard } from '../_skills/load';
import { loadOtherTools } from '../_tool/load';
import { loadWikiCard } from '../_wiki/load';

interface PageProps {
  params?: Promise<{ id?: string }>;
  searchParams?: Promise<AddressParams>;
}

export const generateMetadata = adminTitle('courses', { name: courseName });

const MARKS = ['added', 'changed', 'copied', 'again', 'offered', 'enrol'] as const;

function markOf(query: AddressParams | undefined): Mark {
  return MARKS.find((mark) => query?.[mark] === '1') ?? null;
}

/** Why the page was opened. `download`: a file that was asked for could not be given. */
const reasonsOf = (query: AddressParams | undefined) => ({
  mark: markOf(query),
  refusedFile: typeof query?.download === 'string' ? query.download : null,
});

/** A later page of the learners, or a filter of them. */
const asksLearners = (query: AddressParams): boolean =>
  typeof query.after === 'string' || statusOf(query.status) !== 'all' || amongOf(query) !== null;

/** Who gets the course and who is on it, each only for someone who may see it. */
function loadPeople({ id, published }: Course, abilities: Abilities, query: AddressParams) {
  const { after, status } = query;
  return Promise.all([
    abilities.remove ? loadAssigned(id) : null,
    abilities.remove ? loadCatalogCard(id, published) : null,
    abilities.remove ? loadJoining(id) : null,
    abilities.readProgress ? loadLearners(id, after, status, amongOf(query)) : null,
  ]);
}

/** What only someone who may change the course sets up in its Details. */
async function loadSettings(course: Course, abilities: Abilities, lms: string) {
  if (!abilities.manageCourses) {
    return { certificates: null, grades: null };
  }
  const [certificates, grades] = await Promise.all([
    loadCertificateCard(course, lms),
    loadGradesCard(course.id),
  ]);
  return { certificates, grades };
}

/**
 * How many learners the course has. Only a draft is waited for: it says on the page who does not see
 * it. A published course has the number on a tab, where it may come later.
 */
async function loadNumbers(course: Course, abilities: Abilities) {
  if (!abilities.readProgress) {
    return {};
  }
  const counting = loadCountsOf(course);
  return course.published
    ? { learnerCount: counting.then((found) => found?.learners) }
    : { counts: await counting };
}

/** What an author writes around the lessons, and the skills they say it gives. */
async function loadWritten(course: Course, { manageCourses, sendAnnouncements }: Abilities) {
  if (!manageCourses) {
    return { announcements: null, discussion: null, glossary: null, wiki: null, skills: null };
  }
  const [announcements, discussion, glossary, wiki, skills] = await Promise.all([
    loadAnnouncementsCard(course, sendAnnouncements),
    loadDiscussionCard(course.id),
    loadGlossaryCard(course.id),
    loadWikiCard(course),
    loadSkillsCard(course.id),
  ]);
  return { announcements, discussion, glossary, wiki, skills };
}

/** What the page shows besides the course itself and its lessons. */
async function loadParts(course: Course, abilities: Abilities, query: AddressParams, lms: string) {
  const [people, address, tools, assistants, feedback, settings, written] = await Promise.all([
    loadPeople(course, abilities, query),
    openAddress(),
    loadOtherTools(course),
    loadAssistants(course),
    loadFeedback(course.id),
    loadSettings(course, abilities, lms),
    loadWritten(course, abilities),
  ]);
  const [assigned, catalog, joining, learners] = people;
  const cards = (
    <>
      {catalog}
      {joining?.card}
    </>
  );
  const own = { assigned, catalog: cards, joining, learners, ...settings, ...written };
  return { ...own, address, tools, assistants, feedback };
}

/** What learners added to collections, and what they handed in, for whoever may read that. */
async function loadWork(courseId: string, content: ModulesView, abilities: Abilities) {
  const reads = abilities.readProgress && hasAssignment(content);
  const [entries, handIns] = await Promise.all([
    loadEntries(courseId, content, abilities),
    reads ? loadHandIns(courseId) : undefined,
  ]);
  return { entries, handIns };
}

/** The course in the address, and what else the address asks for. */
async function askedFor(props: PageProps | undefined) {
  const [params, query] = await Promise.all([props?.params, props?.searchParams]);
  return { id: params?.id, query: query ?? {} };
}

/** The dates of its classroom sessions, or null where it has none. */
async function sessionsOf({ id }: Course, content: Awaited<ReturnType<typeof loadModules>>) {
  const sessions = hasSession(content) ? await loadSessions(id) : undefined;
  return sessions === undefined ? null : <SessionsSection courseId={id} view={sessions} />;
}

export default adminPage('courses', async ({ me }, props: PageProps | undefined) => {
  const { id, query } = await askedFor(props);
  const view = await loadCourseView(id);
  const abilities = abilitiesOf(me.permissions);
  const shared = { view, abilities, ...reasonsOf(query) };
  if (view.kind !== 'course') {
    return <CourseScreen {...shared} assigned={null} learners={null} />;
  }
  const { course } = view;
  const [{ catalog, joining, ...parts }, content, removed, numbers, mayRead, coming] =
    await Promise.all([
      loadParts(course, abilities, query, me.organisationId),
      loadModules(course),
      loadRemoved(course),
      loadNumbers(course, abilities),
      loadMayRead(course, me.permissions),
      isPictureComing(course),
    ]);
  const work = await loadWork(course.id, content, abilities);
  return (
    <FullCourse full={joining?.full ?? false}>
      <CourseScreen
        {...shared}
        // Deleted between the reads: the course itself was asked for first.
        view={parts.assigned?.kind === 'missing' ? parts.assigned : view}
        {...parts}
        catalog={catalog}
        requests={joining?.requests}
        content={content}
        removed={removed}
        sessions={await sessionsOf(course, content)}
        {...numbers}
        {...work}
        atLearners={asksLearners(query)}
        mayRead={mayRead}
      />
      {coming ? <ComingPicture courseId={course.id} /> : null}
    </FullCourse>
  );
});
