export const TOOL_COPY = {
  library: 'Library',
  title: 'Assessment or outside tool',
  lead: 'It is assigned to people on its own for now. It is done when the tool sends back a result.',
  form: 'Assessment or outside tool',
  tool: 'Outside tool',
  toolHint: 'An admin keeps this list in Settings, under Outside tools.',
  chooseTool: 'Choose a tool',
  stopped: (name: string) => `${name} (stopped for now)`,
  searchTools: 'Search tools',
  toolNeeded: 'Choose the tool that this opens.',
  save: 'Save as draft',
  cancel: 'Cancel',
  toolRefused:
    'This tool cannot be used. It may have been removed or changed. Choose another one, or ask an admin.',
  lookFirst: 'The draft may be there already, so look in the library under “On their own” first.',
  noneTitle: 'There is no outside tool to choose',
  noneBody: 'An admin first adds one in Settings, under Outside tools.',
  back: 'Back to the library',
  loading: 'Loading the tools.',
  noList: 'The list of tools could not be loaded.',
  retry: 'Try again',
  noneYet: 'No outside tool is set up yet.',
  askAdmin: 'Ask an admin to set up an outside tool first.',
  toSettings: 'Open Settings',
  link: 'Link in the tool',
  linkHint: 'Optional. Leave it empty to open the tool’s start page.',
} as const;

/** What an author is told of a tool that never finished a lesson, by name where several could be meant. */
export const noResultFrom = (names: readonly string[] = []): string =>
  `No result has come from ${names.join(' or ') || 'this tool'} yet. Until one does, the next lesson stays locked.`;
