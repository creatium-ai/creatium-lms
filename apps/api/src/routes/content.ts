import { type Database, readOnly, type UploadLimits } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { toolsAreOff } from '../lti/opens-at.js';
import { type LtiContext } from '../lti/context.js';
import { type PictureMaker } from '../modules/course-picture/settings.js';
import { type Meetings } from '../modules/meetings/settings.js';
import { type ScormContent } from '../scorm/launch.js';
import { type MediaStore } from '../storage/media-store.js';
import { videoLimits as defaultLimits } from '../videos/settings.js';
import { registerCatalogRoutes } from './catalog.js';
import { registerCmi5PackageRoutes } from './cmi5-packages.js';
import { registerCourseBackupRoutes } from './course-backups.js';
import { registerCourseFileRoutes } from './course-file.js';
import { registerCourseForAssistants } from './course-for-assistants.js';
import { registerCourseEntries } from './course-entries.js';
import { registerCourseModuleRoutes } from './course-modules.js';
import { registerCourseParts } from './course-parts.js';
import { registerCourseSkillRoutes } from './course-skills.js';
import { registerSkillPlanRoutes } from './skill-plans.js';
import { registerRemovedItems } from './removed-items.js';
import { registerCoursePictureRoutes } from './course-pictures.js';
import { registerCoursePreviewRoutes } from './course-preview.js';
import { registerCourseAnnouncementRoutes } from './course-announcements.js';
import { registerCourseGlossaryRoutes } from './course-glossary.js';
import { registerCourseGroupRoutes } from './course-groups.js';
import { registerCourseSessions } from './course-sessions.js';
import { registerCourseSurveyRoutes } from './course-survey.js';
import { registerCourseWikiRoutes } from './course-wiki.js';
import { registerAssignFile } from './assign-file.js';
import { registerEnrolmentList } from './enrolment-list.js';
import { registerCourseRoutes } from './courses.js';
import { registerDraftCourses } from './draft-courses.js';
import { registerCategoryRuleRoutes } from './category-rules.js';
import { registerEnrolmentRuleRoutes } from './enrolment-rules.js';
import { registerBulkDue } from './bulk-due.js';
import { registerCompletionMark } from './completion-mark.js';
import { registerEnrolmentRoutes } from './enrolments.js';
import { registerJoinRequestRoutes } from './join-requests.js';
import { registerLearningPathRoutes } from './learning-paths.js';
import { registerLearningRoutes } from './learning.js';
import { registerLearningLog } from './learning-log.js';
import { registerLessonPageMarkdown } from './lesson-page-markdown.js';
import { pictureForNewCourse, registerMadePictureRoutes } from './made-pictures.js';
import { registerCertificateDownloadRoutes } from './certificate-download.js';
import { registerCourseCertificateRoutes } from './course-certificates.js';
import { registerCertificateRenewalRoute } from './certificate-renewal.js';
import { registerPriorLearningRoutes } from './prior-learning.js';
import { registerCourseGradeRoutes } from './course-grades.js';
import { registerPageVersions } from './lesson-page-versions.js';
import { registerLessonPageRoutes } from './lesson-pages.js';
import { registerLessonReport } from './lesson-report.js';
import { registerMyGlossaryRoutes } from './my-glossary.js';
import { registerMyPathRoutes } from './my-paths.js';
import { registerMySurveyRoutes } from './my-survey.js';
import { registerLibraryPackages } from './library-packages.js';
import { registerPackagesStatusRoute } from './packages-status.js';
import { registerPathAssignmentRoutes } from './path-assignments.js';
import { registerPathReportRoutes } from './path-reports.js';
import { registerPollReport } from './poll-report.js';
import { registerProgressReportRoutes } from './progress-report.js';
import { type LessonFileOptions } from './lesson-files.js';
import { lessonFileMaxBytes } from '../lesson-files/settings.js';
import { registerProgressSummaryRoutes } from './progress-summary.js';
import { registerSampleCourseRoute, type SampleOptions } from './sample-course.js';
import { registerScormPackageRoutes } from './scorm-packages.js';
import { registerTeamRequestRoutes } from './team-requests.js';

/** Where uploads are kept, and played from. */
interface Uploads {
  media?: MediaStore;
  scorm?: ScormContent;
  /** The largest video taken; see `videoLimits`. */
  videoLimits?: UploadLimits;
  /** Whether the library keeps packages too. */
  libraryPackages?: boolean;
}

interface ContentOptions extends Uploads, LessonFileOptions, SampleOptions {
  maker: PictureMaker;
  meetings?: Meetings;
}

/** Learning paths: what is in them, who has them and how far those are. */
function registerPaths(api: Api, db: () => Database): void {
  registerLearningPathRoutes(api, db);
  registerPathAssignmentRoutes(api, db);
  registerMyPathRoutes(api, db);
  registerPathReportRoutes(api, db);
}

/** What a course asks its people and what they answer, what it tells them, and its words. */
function registerFeedbackAndNews(api: Api, db: () => Database): void {
  registerCourseSurveyRoutes(api, db);
  registerMySurveyRoutes(api, db);
  registerCourseAnnouncementRoutes(api, db);
  registerCourseGlossaryRoutes(api, db);
  registerMyGlossaryRoutes(api, db);
  registerCourseWikiRoutes(api, db);
}

/** Whether a course gives a certificate or a grade, and the learner's own ones. */
function registerAwards(api: Api, db: () => Database): void {
  registerCourseCertificateRoutes(api, db);
  registerCourseGradeRoutes(api, db);
  registerCertificateDownloadRoutes(api, db);
  registerCertificateRenewalRoute(api, db);
  registerPriorLearningRoutes(api, db);
}

/** How far people are, and the groups of a course it can be asked for. */
function registerReports(api: Api, db: () => Database, meetings?: Meetings): void {
  registerProgressReportRoutes(api, db);
  registerCourseSkillRoutes(api, db);
  registerSkillPlanRoutes(api, db);
  registerLessonReport(api, db);
  registerPollReport(api, db);
  registerCourseGroupRoutes(api, db);
  registerCourseSessions(api, db, meetings);
  registerProgressSummaryRoutes(api, db);
  registerLearningLog(api, db);
}

/** SCORM and cmi5 packages: whether they are taken, and where they go. */
function registerPackages(
  api: Api,
  db: () => Database,
  { scorm, libraryPackages = false }: Uploads,
): void {
  const configured = scorm !== undefined;
  registerPackagesStatusRoute(api, { configured, library: configured && libraryPackages });
  registerScormPackageRoutes(api, db, scorm);
  registerCmi5PackageRoutes(api, db, scorm?.store);
  if (libraryPackages) {
    registerLibraryPackages(api, db, scorm);
  }
}

/** Pages that are written here, and how they were before. */
function registerPages(api: Api, db: () => Database): void {
  registerLessonPageRoutes(api, db);
  registerPageVersions(api, db);
  registerLessonPageMarkdown(api, db);
}

/** Who has a course, and who is done without opening it. */
function registerEnrolments(api: Api, db: () => Database): void {
  registerEnrolmentRoutes(api, db);
  registerAssignFile(api, db);
  registerBulkDue(api, db);
  registerEnrolmentList(api, db);
  registerCompletionMark(api, db);
}

/** How people join a course by themselves, and who says yes. */
function registerJoining(api: Api, db: () => Database): void {
  registerCatalogRoutes(api, db);
  registerJoinRequestRoutes(api, db);
  registerTeamRequestRoutes(api, db);
}

/** Courses, enrolments, learning, progress and learning paths. */
export function registerContentRoutes(
  api: Api,
  db: () => Database,
  lti: () => LtiContext,
  options: ContentOptions,
): void {
  const { media, maker, scorm, videoLimits = defaultLimits(), ...sample } = options;
  registerJoining(api, db);
  registerSampleCourseRoute(api, db, sample);
  registerCourseRoutes(api, db, lti, sample.webOrigin, pictureForNewCourse(db, maker));
  registerDraftCourses(api, db);
  registerMadePictureRoutes(api, db, maker);
  registerCoursePictureRoutes(api, db);
  const { maxBytes: maxVideoBytes } = videoLimits;
  const { lessonFileMaxBytes: maxLessonFileBytes = lessonFileMaxBytes() } = options;
  const settings = toolsAreOff(lti) ? undefined : lti().settings;
  const stores = { packages: scorm?.store, videos: media };
  const takes = { maxVideoBytes, maxLessonFileBytes, playsH5p: scorm?.playsH5p };
  const fileOptions = { ...stores, ...takes, settings };
  registerCourseFileRoutes(api, db, fileOptions);
  registerCourseBackupRoutes(api, db, fileOptions);
  registerCourseModuleRoutes(api, db, lti);
  registerCourseParts(api, db, lti);
  registerRemovedItems(api, db, lti);
  registerCourseEntries(api, db);
  registerFeedbackAndNews(api, db);
  registerCourseForAssistants(api, db, sample.webOrigin);
  registerCoursePreviewRoutes(api, readOnly(db), scorm);
  registerPages(api, db);
  registerEnrolments(api, db);
  registerPackages(api, db, options);
  registerLearningRoutes(api, db, lti, scorm, maker.ai);
  registerReports(api, db, options.meetings);
  registerEnrolmentRuleRoutes(api, db);
  registerCategoryRuleRoutes(api, db);
  registerPaths(api, db);
  registerAwards(api, db);
}
