import { type Section } from './section.js';

/** What the company itself gave somebody or asked of them, and what they wrote in it. */
export const COMPANY_SECTIONS: Readonly<
  Record<'badges' | 'accepted_policies' | 'community' | 'community_reports', Section>
> = {
  badges: {
    title: 'Badges',
    columns: [
      ['badge', 'Badge'],
      ['for', 'For'],
      ['given_at', 'Given'],
      ['taken_back_at', 'Taken back'],
      ['taken_back_by_admin', 'Taken back by an admin'],
      ['public_page', 'Public page'],
    ],
  },
  accepted_policies: {
    title: 'Accepted policies',
    columns: [
      ['policy', 'Policy'],
      ['version', 'Version'],
      ['accepted_at', 'Accepted'],
    ],
  },
  community: {
    title: 'Posts and replies in Community',
    columns: [
      ['kind', 'What'],
      ['course', 'Course'],
      ['title', 'Title'],
      ['body', 'Text'],
      ['created_at', 'Written'],
      ['edited_at', 'Edited'],
    ],
  },
  community_reports: { title: 'Reported in Community', columns: [['created_at', 'Reported']] },
};
