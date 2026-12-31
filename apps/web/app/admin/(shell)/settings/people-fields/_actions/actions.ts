'use server';

import { addField, orderFields, type AddResult, type OrderResult } from './fields';

// Server actions, so Next.js checks that a call comes from this site before it runs. Each
// argument is read again as untrusted input by the function it is handed to.
export async function addFieldAction(input: unknown): Promise<AddResult> {
  return addField(input);
}

export async function orderFieldsAction(input: unknown): Promise<OrderResult> {
  return orderFields(input);
}
