import { z } from 'zod';

/** What the tools of an assistant are about, in the order pages show them. An admin turns each off. */
export const McpToolGroup = z.enum(['learning', 'courses', 'people', 'progress']);
export type McpToolGroup = z.infer<typeof McpToolGroup>;

/** A tool for the people who decide about it: `label` says what it does in their words. */
export const McpTool = z.object({
  name: z.string(),
  label: z.string(),
  does: z.enum(['reads', 'changes']),
});
export type McpTool = z.infer<typeof McpTool>;

/** Only groups that have a tool are ever answered. */
export const McpGroupTools = z.object({ id: McpToolGroup, tools: z.array(McpTool) });
export type McpGroupTools = z.infer<typeof McpGroupTools>;

export const McpGroupSetting = McpGroupTools.extend({ on: z.boolean() });
export type McpGroupSetting = z.infer<typeof McpGroupSetting>;

/** Every group that is off, of those the admin was shown. Any other keeps the state it has. */
export const McpGroupsOff = z
  .array(McpToolGroup)
  .refine((groups) => new Set(groups).size === groups.length, 'Name each group once');
