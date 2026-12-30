'use server';

import { changeField, type ChangeResult } from './change-field';
import { askUse, deleteField, type DeleteResult, type UseResult } from './delete-field';
import { addField, orderFields, type AddResult, type OrderResult } from './fields';

// Server actions, so Next.js checks that a call comes from this site before it runs. Each
// argument is read again as untrusted input by the function it is handed to.
export async function addFieldAction(input: unknown): Promise<AddResult> {
  return addField(input);
}

export async function orderFieldsAction(input: unknown): Promise<OrderResult> {
  return orderFields(input);
}

export async function changeFieldAction(id: unknown, input: unknown): Promise<ChangeResult> {
  return changeField(id, input);
}

export async function askUseAction(id: unknown): Promise<UseResult> {
  return askUse(id);
}

export async function deleteFieldAction(id: unknown, seen: unknown): Promise<DeleteResult> {
  return deleteField(id, seen);
}
