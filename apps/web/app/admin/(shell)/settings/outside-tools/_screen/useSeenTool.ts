import type { LtiField } from '@open-lms/contracts';
import { useState } from 'react';
import { useLostSaves } from '../../../../_form/useLostSaves';
import type { Refused } from '../_actions/outcome';
import { beforeMyTicks } from '../_state/allowed';
import { checkTool, type ToolCheck, type ToolValues } from '../_state/form';
import type { OutsideTool } from '../_state/tool';

interface SeenTool {
  /** What there is to send, or the fields that are wrong. */
  check: (values: ToolValues) => ToolCheck;
  /** The personal fields as they were before mine were ticked and unticked. */
  allowedBefore: (values: ToolValues) => LtiField[];
  /** Why `values` were not saved. Without an answer they may be. */
  hear: (refused: Refused, values: ToolValues) => void;
}

/** What the form knows of the tool it changes, to tell its own changes from someone else's. */
export function useSeenTool(tool: OutsideTool | null, met: OutsideTool | null): SeenTool {
  // The page can be drawn again with someone else's change while the form is open.
  const [first] = useState(tool);
  // `met`: the tool an add turned out to have made already, as it is now.
  const opened = met ?? first;
  const { lost: tried, lose } = useLostSaves<ToolValues>();
  return {
    check: (values) => checkTool(values, opened, tried),
    allowedBefore: (values) =>
      beforeMyTicks(values.allowedFields, [
        opened?.allowedFields ?? [],
        ...tried.map((one) => one.allowedFields),
      ]),
    hear: ({ reason }, values) => {
      // A lost add is not a lost change: what a tool made by it has is compared when it is met.
      if (reason === 'unreachable' && opened) {
        lose(values);
      }
    },
  };
}
