/** Its title, as a notification has it: a deleted one can be found by nothing else. */
type Announced = { title: string };
function announced({ title }: Announced): Announced {
  if (typeof title !== 'string' || title === '' || title.length > 80) {
    throw new Error('audit: an announcement is recorded by its title only');
  }
  return { title };
}

export interface AnnouncementAudit {
  'course.announcement_added': Announced;
  'course.announcement_changed': Announced;
  'course.announcement_deleted': Announced;
}

export const ANNOUNCEMENT_DETAILS = {
  'course.announcement_added': announced,
  'course.announcement_changed': announced,
  'course.announcement_deleted': announced,
};

export const ANNOUNCEMENT_TARGETS = {
  'course.announcement_added': 'course',
  'course.announcement_changed': 'course',
  'course.announcement_deleted': 'course',
} as const;
