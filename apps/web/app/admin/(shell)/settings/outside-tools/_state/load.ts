import 'server-only';
import { fetchLtiTools } from '../../../../../_api/lti-tools';
import { problemOf, type ListProblem } from '../../../../_list/problem';
import { toOutsideTool, type OutsideTool } from './tool';

export type ToolsView =
  | {
      kind: 'list';
      tools: OutsideTool[];
      /** Whether this install sends anything about a person to a tool at all. */
      sharesPersonData: boolean;
      /** Whoever runs the server allows add-ons: tools that come as a file. */
      takesAddons?: true;
    }
  /** Outside tools are not switched on for this server. */
  | { kind: 'off' }
  | { kind: 'problem'; problem: ListProblem };

export async function loadTools(): Promise<ToolsView> {
  const answer = await fetchLtiTools();
  if (answer.ok) {
    const { items, sharesPersonData, takesAddons } = answer.data;
    const tools = items.map(toOutsideTool);
    return { kind: 'list', tools, sharesPersonData, ...(takesAddons && { takesAddons }) };
  }
  return answer.kind === 'off' ? { kind: 'off' } : { kind: 'problem', problem: problemOf(answer) };
}
