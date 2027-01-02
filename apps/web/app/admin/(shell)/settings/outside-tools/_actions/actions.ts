'use server';

import { addTool, changeTool, removeTool, testTool } from './tools';
import type { AddResult, ChangeResult, RemoveResult, TestResult } from './tools';

// Server actions, so Next.js checks that a call comes from this site before it runs. Each
// argument is read again as untrusted input by the function it is handed to.
export async function addToolAction(input: unknown): Promise<AddResult> {
  return addTool(input);
}

export async function changeToolAction(
  id: unknown,
  input: unknown,
  openedWith: unknown,
): Promise<ChangeResult> {
  return changeTool(id, input, openedWith);
}

export async function removeToolAction(id: unknown, seenUpdatedAt: unknown): Promise<RemoveResult> {
  return removeTool(id, seenUpdatedAt);
}

export async function testToolAction(id: unknown): Promise<TestResult> {
  return testTool(id);
}
