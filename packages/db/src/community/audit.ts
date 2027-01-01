/** Changes to Community. A record never says who wrote something, or what. */
export interface CommunityAudit {
  'community.turned_on': Record<string, never>;
  'community.turned_off': Record<string, never>;
  'community.post_removed': Record<string, never>;
  'community.post_closed': Record<string, never>;
  'community.post_opened': Record<string, never>;
  'community.post_pinned': Record<string, never>;
  'community.post_unpinned': Record<string, never>;
  'community.reports_closed': Record<string, never>;
  /** The space of one course. */
  'community.course_turned_on': Record<string, never>;
  'community.course_turned_off': Record<string, never>;
  'community.course_post_removed': Record<string, never>;
  'community.course_post_closed': Record<string, never>;
  'community.course_post_opened': Record<string, never>;
  'community.course_post_pinned': Record<string, never>;
  'community.course_post_unpinned': Record<string, never>;
  'community.course_reports_closed': Record<string, never>;
}

const none = (): Record<string, never> => ({});

export const COMMUNITY_DETAILS = {
  'community.turned_on': none,
  'community.turned_off': none,
  'community.post_removed': none,
  'community.post_closed': none,
  'community.post_opened': none,
  'community.post_pinned': none,
  'community.post_unpinned': none,
  'community.reports_closed': none,
  'community.course_turned_on': none,
  'community.course_turned_off': none,
  'community.course_post_removed': none,
  'community.course_post_closed': none,
  'community.course_post_opened': none,
  'community.course_post_pinned': none,
  'community.course_post_unpinned': none,
  'community.course_reports_closed': none,
};

const COMPANY = 'organisation';
const COURSE = 'course';
export const COMMUNITY_TARGETS = {
  'community.turned_on': COMPANY,
  'community.turned_off': COMPANY,
  'community.post_removed': COMPANY,
  'community.post_closed': COMPANY,
  'community.post_opened': COMPANY,
  'community.post_pinned': COMPANY,
  'community.post_unpinned': COMPANY,
  'community.reports_closed': COMPANY,
  'community.course_turned_on': COURSE,
  'community.course_turned_off': COURSE,
  'community.course_post_removed': COURSE,
  'community.course_post_closed': COURSE,
  'community.course_post_opened': COURSE,
  'community.course_post_pinned': COURSE,
  'community.course_post_unpinned': COURSE,
  'community.course_reports_closed': COURSE,
} as const;

/** What was done in the space of a course is on record under that course. */
export const IN_COURSE = {
  'community.post_removed': 'community.course_post_removed',
  'community.post_closed': 'community.course_post_closed',
  'community.post_opened': 'community.course_post_opened',
  'community.post_pinned': 'community.course_post_pinned',
  'community.post_unpinned': 'community.course_post_unpinned',
  'community.reports_closed': 'community.course_reports_closed',
} as const;
