import { z } from 'zod';

export * from './access.js';
export * from './attempts.js';
export * from './mcp-settings.js';
export * from './mcp-tools.js';
export * from './api.js';
export * from './courses/index.js';
export * from './wiki.js';
export * from './audit.js';
export * from './learning-log.js';
export * from './ai-coach.js';
export * from './brand.js';
export * from './desktop-release.js';
export * from './website-brand.js';
export * from './company-sign-in.js';
export * from './company-sign-up.js';
export * from './my-lms.js';
export * from './group-role-mappings.js';
export * from './cloud-files.js';
export * from './connectors.js';
export * from './ai-provider.js';
export * from './seen-time.js';
export * from './creatium.js';
export * from './creatium-courses.js';
export * from './meeting-server.js';
export * from './spreadsheet-text.js';
export * from './mail-settings.js';
export * from './background-jobs.js';
export * from './course-emails.js';
export * from './reminders.js';
export * from './badges.js';
export * from './community.js';
export * from './company-policies.js';
export * from './policy-page.js';
export * from './company-registration.js';
export { isPublicMail } from './public-mail.js';
export * from './saved-reports.js';
export * from './time-zone.js';
export * from './calendar-events.js';
export * from './calendar-import.js';
export * from './notifications.js';
export * from './messages.js';
export * from './devices.js';
export * from './groups.js';
export * from './lti.js';
export * from './lti-shared.js';
export * from './people.js';
export * from './people-import.js';
export * from './invites.js';
export * from './invite-join.js';
export * from './google-sign-in.js';
export * from './move.js';
export * from './move-in.js';
export * from './move-out.js';
export * from './my-sign-in.js';
export * from './calendar-link.js';
export * from './notice-choices.js';
export * from './first-admin.js';
export * from './library.js';
export * from './library-package.js';
export * from './questions.js';
export * from './languages.js';
export * from './one-spelling.js';
export * from './org-unit-order.js';
export * from './org-units.js';
export * from './job-targets.js';
export * from './own-fields.js';
export * from './own-values.js';
export * from './overview.js';
export * from './analytics.js';
export * from './at-risk.js';
export * from './due-date.js';
export * from './join-code.js';
export * from './enrolment-rules.js';
export * from './category-rules.js';
export * from './learning-paths/index.js';
export * from './scim-tokens.js';
export * from './webhooks.js';
export * from './addon-addresses.js';
export * from './addons.js';
export * from './setup.js';
export * from './whole-characters.js';
export * from './seen-name.js';
export * from './work-details.js';

export const HealthResponse = z.object({
  status: z.literal('ok'),
  version: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

export const ReadyResponse = z.object({
  ready: z.boolean(),
  checks: z.record(z.string(), z.boolean()),
});
export type ReadyResponse = z.infer<typeof ReadyResponse>;

export const CourseSummary = z.object({
  id: z.uuid(),
  title: z.string().min(1),
  published: z.boolean(),
});
export type CourseSummary = z.infer<typeof CourseSummary>;

export * from './learner/index.js';
export * from './prior-learning.js';
export * from './skill-plans.js';
