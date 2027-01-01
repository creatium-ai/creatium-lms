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
};

const COMPANY = 'organisation';
export const COMMUNITY_TARGETS = {
  'community.turned_on': COMPANY,
  'community.turned_off': COMPANY,
  'community.post_removed': COMPANY,
  'community.post_closed': COMPANY,
  'community.post_opened': COMPANY,
  'community.post_pinned': COMPANY,
  'community.post_unpinned': COMPANY,
  'community.reports_closed': COMPANY,
  'community.course_turned_on': 'course',
  'community.course_turned_off': 'course',
} as const;
