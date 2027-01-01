'use server';

import { addOne, changeOne, removeOne, renewOne, testOne } from './_state/change';
import type {
  AddResult,
  ChangeResult,
  RemoveResult,
  SecretResult,
  TestResult,
} from './_state/change';

// Server actions, so Next.js checks that a call comes from this site before it runs. What comes
// is read again as untrusted input by the function it is handed to.
export async function addWebhookAction(input: unknown): Promise<AddResult> {
  return addOne(input);
}

export async function changeWebhookAction(id: unknown, input: unknown): Promise<ChangeResult> {
  return changeOne(id, input);
}

export async function renewSecretAction(id: unknown, input: unknown): Promise<SecretResult> {
  return renewOne(id, input);
}

export async function removeWebhookAction(id: unknown): Promise<RemoveResult> {
  return removeOne(id);
}

export async function testWebhookAction(id: unknown): Promise<TestResult> {
  return testOne(id);
}
