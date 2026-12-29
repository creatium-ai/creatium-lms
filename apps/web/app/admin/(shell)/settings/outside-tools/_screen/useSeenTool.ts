import type { LtiToolChange } from '@open-lms/contracts';
import { useState } from 'react';
import { useLostSaves } from '../../../../_form/useLostSaves';
import type { Refused } from '../_actions/outcome';
import { checkTool, type ToolCheck, type ToolValues } from '../_state/form';
import type { OutsideTool } from '../_state/tool';
import { saveChange, type Saved } from './save-change';

interface SeenTool {
  /** The latest tool that the form has seen. */
  tool: OutsideTool | null;
  /** Saves the change of the tool that is there. The form goes on from what someone else saved. */
  save: (id: string, body: LtiToolChange, values: ToolValues) => Promise<Saved>;
  /** What there is to send, or the fields that are wrong. */
  check: (values: ToolValues) => ToolCheck;
  /** Why `values` were not saved. Without an answer they may be. */
  hear: (refused: Refused, values: ToolValues) => void;
}

/** What the form knows of the tool it changes, to tell its own changes from someone else's. */
export function useSeenTool(tool: OutsideTool | null, met: OutsideTool | null): SeenTool {
  // The page can be drawn again with someone else's change while the form is open.
  const [first] = useState(tool);
  // `met`: the tool an add turned out to have made already, as it is now.
  const [theirs, setTheirs] = useState<OutsideTool | null>(null);
  const opened = theirs ?? met ?? first;
  const { lost: tried, lose, forget } = useLostSaves<ToolValues>();
  return {
    tool: opened,
    check: (values) => checkTool(values, opened, tried),
    save: async (id, body, values) => {
      // A change is sent only of a tool that is there.
      const saved = await saveChange(id, { body, values, opened: opened as OutsideTool, tried });
      if (saved.now) {
        setTheirs(saved.now);
        forget();
      }
      return saved;
    },
    hear: ({ reason }, values) => {
      // A lost add is not a lost change: what a tool made by it has is compared when it is met.
      if (reason === 'unreachable' && opened) {
        lose(values);
      }
    },
  };
}
