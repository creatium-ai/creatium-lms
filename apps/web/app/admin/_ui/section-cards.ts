export interface SectionCard {
  /** A square photo under `public/`, decorative. */
  photo: string;
  /** What the page is for, short enough for a card. */
  line: string;
}

const photo = (name: string): string => `/section-cards/${name}.webp`;

/** How the menu's panels draw each page of a section, by the page's key. */
export const SECTION_CARDS: Readonly<Record<string, SectionCard>> = {
  people: { photo: photo('members'), line: 'Everyone here, and the groups they are in' },
  organisation: { photo: photo('teams'), line: 'Divisions and teams, and who manages them' },
  roles: { photo: photo('roles'), line: 'Who is an admin, creator, manager or auditor' },
  connectors: { photo: photo('connectors'), line: 'The apps this LMS may read from' },
  mcp: { photo: photo('mcp'), line: 'AI assistants that learners connect' },
  'outside-tools': { photo: photo('outside-tools'), line: 'Learning tools a course can open' },
  'sign-in': { photo: photo('sign-in'), line: 'How people sign in, and the role they get' },
  ai: { photo: photo('ai-provider'), line: 'Whose AI your features use, and its key' },
  'ai-coach': { photo: photo('ai-coach'), line: 'The coach on every learning page' },
  audit: { photo: photo('audit-log'), line: 'Who changed what, and when' },
};
