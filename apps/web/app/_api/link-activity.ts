import type { LinkActivity, LinkOpening } from '@open-lms/contracts';

/** What only a link has: what someone does there, and where it opens. */
export interface LinkShown {
  activity?: LinkActivity;
  openIn?: LinkOpening;
}

/** What people call a link that is more than a page to read. */
export const ACTIVITY_LABEL: Readonly<Record<LinkActivity, string>> = {
  video: 'Video',
  assessment: 'Assessment',
  roleplay: 'Roleplay',
  coach: 'Coach',
  simulation: 'Simulation',
};
