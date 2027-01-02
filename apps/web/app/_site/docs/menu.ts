/** The guides in the order the docs show them. Each one is `guides/<file>.md`. */
export interface Guide {
  file: string;
  title: string;
  /** A guide to one platform: its buttons say "Install with". */
  install?: true;
  /** A picture in `public/assets/site/img`, for its card. */
  logo?: string;
}

export interface GuideGroup {
  title: string;
  pages: readonly Guide[];
}

export const GUIDE_GROUPS: readonly GuideGroup[] = [
  {
    title: 'Get started',
    pages: [
      { file: 'introduction', title: 'Introduction' },
      { file: 'how-it-works', title: 'How it works' },
      { file: 'status', title: 'What is ready' },
      { file: 'deploy-with-ai', title: 'Install with AI', logo: 'claude' },
    ],
  },
  {
    title: 'Install',
    pages: [
      { file: 'own-server', title: 'Your own server', install: true, logo: 'docker' },
      { file: 'render', title: 'Render', install: true, logo: 'render' },
      { file: 'google-cloud', title: 'Google Cloud', install: true, logo: 'google-cloud' },
      { file: 'aws', title: 'AWS', install: true },
      { file: 'railway', title: 'Railway', install: true, logo: 'railway' },
      { file: 'coolify-dokploy', title: 'Coolify and Dokploy', install: true, logo: 'coolify' },
      { file: 'kubernetes', title: 'Kubernetes', install: true, logo: 'kubernetes' },
    ],
  },
  {
    title: 'Set up',
    pages: [
      { file: 'after-install', title: 'After the install' },
      { file: 'settings', title: 'Settings' },
      { file: 'brand', title: 'Name, logo and coach' },
      { file: 'email', title: 'Invites by email' },
      { file: 'sample-data', title: 'Sample data' },
    ],
  },
  {
    title: 'Sign-in',
    pages: [
      { file: 'google', title: 'Continue with Google' },
      { file: 'sign-in', title: 'Google, Microsoft, Okta' },
      { file: 'saml', title: 'SAML' },
      { file: 'ldap', title: 'LDAP and Active Directory' },
      { file: 'account-sync', title: 'Account sync (SCIM)' },
      { file: 'group-roles', title: 'Roles from groups' },
      { file: 'two-step', title: 'Two-step sign-in' },
    ],
  },
  {
    title: 'Courses',
    pages: [
      { file: 'courses', title: 'Create a course' },
      { file: 'library', title: 'The library' },
      { file: 'videos-packages', title: 'Videos and packages' },
      { file: 'outside-tools', title: 'Coaches and outside tools' },
      { file: 'connectors', title: 'Connectors' },
    ],
  },
  {
    title: 'People',
    pages: [
      { file: 'people', title: 'People, teams and groups' },
      { file: 'roles', title: 'Roles' },
      { file: 'analytics', title: 'Analytics' },
      { file: 'audit-log', title: 'Audit log' },
    ],
  },
  {
    title: 'Learners',
    pages: [
      { file: 'learner-guide', title: 'For learners' },
      { file: 'accessibility', title: 'Accessibility' },
      { file: 'ai-assistants', title: 'Claude and ChatGPT' },
    ],
  },
  {
    title: 'Keep it running',
    pages: [
      { file: 'backups', title: 'Backups' },
      { file: 'upgrades', title: 'Upgrades' },
      { file: 'troubleshooting', title: 'Troubleshooting' },
    ],
  },
  {
    title: 'Build with it',
    pages: [
      { file: 'api', title: 'API' },
      { file: 'contributing', title: 'Contributing' },
    ],
  },
];
