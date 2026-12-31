import 'server-only';
import { RegisterDeviceBody, RemoveDeviceBody } from '@open-lms/contracts';
import { z } from 'zod';
import { callApi, type ApiResult } from './call';

const bodies = { PUT: RegisterDeviceBody, DELETE: RemoveDeviceBody };
type Method = 'GET' | keyof typeof bodies;

async function callDevices(method: Method, body?: unknown): Promise<ApiResult<null>> {
  const result = await callApi({ method, path: '/me/devices', body, shape: z.null() });
  if (result.ok || result.failure.code !== 'unexpected') {
    return result;
  }
  // The phone needs these statuses even when the response has no error body.
  const { status, requestId } = result.failure;
  if (status !== 404 && status !== 409) {
    return result;
  }
  const code = status === 404 ? 'not_found' : 'conflict';
  return { ok: false, failure: { code, status, requestId } };
}

async function changeDevice(method: keyof typeof bodies, input: unknown): Promise<ApiResult<null>> {
  const body = bodies[method].safeParse(input);
  if (!body.success) {
    return { ok: false, failure: { code: 'validation_failed', status: 400, requestId: null } };
  }
  return callDevices(method, body.data);
}

export const checkDevices = () => callDevices('GET');
export const registerDevice = (input: unknown) => changeDevice('PUT', input);
export const removeDevice = (input: unknown) => changeDevice('DELETE', input);
