import { type Section } from './sections.js';

/** What the company itself gave somebody, or asked of them. */
export const COMPANY_SECTIONS: Readonly<Record<'badges' | 'accepted_policies', Section>> = {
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
};
