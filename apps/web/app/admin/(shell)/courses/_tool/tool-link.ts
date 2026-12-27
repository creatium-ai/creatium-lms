/** The tool that is chosen, if any, and where in it people start. Empty: its own start page. */
export interface ToolLink {
  toolId: string | null;
  url: string;
}

/**
 * The link once a tool is chosen. It belongs to one tool: another starts at its own page, and the
 * tool that was `saved` gets its link back. One typed before any tool was chosen is for the first.
 */
export function linkFor(toolId: string, chosen: ToolLink, saved?: ToolLink): string {
  if (chosen.toolId === null) {
    return chosen.url;
  }
  return toolId === saved?.toolId ? saved.url : '';
}
