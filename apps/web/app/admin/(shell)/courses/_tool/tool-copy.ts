export const TOOL_COPY = {
  library: 'Library',
  title: 'Assessment or outside tool',
  lead: 'It is assigned to people on its own for now. It is done when the tool sends back a result.',
  form: 'Assessment or outside tool',
  tool: 'Outside tool',
  toolHint: 'An admin keeps this list in Settings, under Outside tools.',
  chooseTool: 'Choose a tool',
  searchTools: 'Search tools',
  toolNeeded: 'Choose the tool that this opens.',
  save: 'Save as draft',
  cancel: 'Cancel',
  toolRefused:
    'This tool cannot be used. It may have been removed or changed. Choose another one, or ask an admin.',
  lookFirst:
    'The draft may be there already, so look in the library under “Assigned on their own” first.',
  noneTitle: 'There is no outside tool to choose',
  noneBody: 'An admin first adds one in Settings, under Outside tools.',
  back: 'Back to the library',
} as const;
