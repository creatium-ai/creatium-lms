'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { newId } from '../../../../../_ui/new-id';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { addToolAction, changeToolAction } from '../_actions/actions';
import type { AddResult, ChangeResult } from '../_actions/tools';
import { REGISTER_AGAIN } from '../_copy/form';
import { reasonText } from '../_copy/reasons';
import { SAID } from '../_copy/screen';
import { TOOL_FIELDS, valuesOf, type ToolField, type ToolValues } from '../_state/form';
import { movedTool } from '../_state/moved-tool';
import type { OutsideTool } from '../_state/tool';
import { useSeenTool } from './useSeenTool';
import type { Refused } from '../_actions/outcome';

interface FormState {
  wrong: readonly ToolField[];
  /** A problem that is not about one field. */
  problem: string | null;
}
const isEmpty = (body: object): boolean => Object.keys(body).length === 0;
const CLEAN: FormState = { wrong: [], problem: null };

export interface ToolForm extends FormState {
  values: ToolValues;
  set: (change: Partial<ToolValues>) => void;
  idOf: (field: ToolField) => string;
  submit: (event: FormEvent) => void;
  /** The tool the form changes: the given one, or one an earlier try added. Null: a new one. */
  tool: OutsideTool | null;
  /** The tool that was just added: from then on the dialog is about our addresses. */
  added: OutsideTool | null;
}

export interface ToolFormOptions {
  /** The tool to change; null to add one. */
  tool: OutsideTool | null;
  changes: Changes;
  onChanged: () => void;
}

function useFocusOnWrong(wrong: readonly ToolField[], base: string): void {
  useEffect(() => {
    const first = TOOL_FIELDS.find((field) => wrong.includes(field));
    if (first !== undefined) {
      document.getElementById(`${base}-${first}`)?.focus();
    }
  }, [wrong, base]);
}

interface Heard {
  changes: Changes;
  onChanged: () => void;
  setAdded: (tool: OutsideTool) => void;
  setState: (state: FormState) => void;
  onMoved: (tool: OutsideTool, isOtherKey: boolean) => void;
  onRefused: (refused: Refused) => void;
}

/** What the form does with each answer. */
function answersOf(on: Heard) {
  return (result: AddResult | ChangeResult | null): void => {
    if (result === null) {
      return;
    }
    if (result.kind === 'added') {
      on.setAdded(result.tool);
    } else if (result.kind === 'moved') {
      on.onMoved(result.tool, result.isOtherKey);
    } else if (result.kind === 'changed') {
      on.changes.say({ tone: 'done', text: SAID.changed });
      on.onChanged();
    } else if (result.kind === 'invalid') {
      on.setState({ wrong: result.fields, problem: null });
    } else if (result.kind === 'refused') {
      on.onRefused(result);
    }
  };
}

/** The tool the form changes: the given one, or one that an earlier try to add had made. */
function useThere(tool: OutsideTool | null) {
  const [met, meet] = useState<OutsideTool | null>(null);
  const [addKey, setAddKey] = useState(newId);
  const there = tool ?? met;
  const seen = useSeenTool(tool, met);
  const refusalText = (refused: Refused, values: ToolValues) => {
    if (!there && refused.reason === 'gone') {
      setAddKey(newId());
      return REGISTER_AGAIN;
    }
    seen.hear(refused, values);
    return reasonText(refused.reason, refused.requestId);
  };
  return { there, seen, meet, addKey, refusalText };
}

/** The form that adds a tool, or changes one. */
export function useToolForm({ tool, changes, onChanged }: ToolFormOptions): ToolForm {
  const base = useId();
  const { there, seen, meet, addKey, refusalText } = useThere(tool);
  const [values, setValues] = useState(() => valuesOf(tool));
  const [state, setState] = useState<FormState>(CLEAN);
  const [added, setAdded] = useState<OutsideTool | null>(null);
  useFocusOnWrong(state.wrong, base);
  const onMoved = (found: OutsideTool, isOtherKey: boolean) => {
    const moved = movedTool(found, values, isOtherKey);
    meet(found);
    setValues(moved.values);
    setState({ wrong: [], problem: moved.problem });
  };
  const onRefused = (refused: Refused) => {
    setState({ wrong: [], problem: refusalText(refused, values) });
  };
  const hear = answersOf({ changes, onChanged, setAdded, setState, onMoved, onRefused });
  const send = async (body: unknown): Promise<void> => {
    hear(
      await changes.run<AddResult | ChangeResult>(() =>
        there
          ? changeToolAction(there.id, body, seen.allowedBefore(values))
          : addToolAction({ ...(body as object), addKey }),
      ),
    );
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const checked = seen.check(values);
    setState(checked.ok ? CLEAN : { wrong: checked.fields, problem: null });
    if (checked.ok && isEmpty(checked.body)) {
      onChanged();
    } else if (checked.ok) {
      void send(checked.body);
    }
  };
  const set = (change: Partial<ToolValues>) => setValues((now) => ({ ...now, ...change }));
  return { values, set, idOf: (field) => `${base}-${field}`, ...state, submit, added, tool: there };
}
