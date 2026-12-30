import 'server-only';
import { MySignIn, type MyPasswordBody } from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';

/** How the signed-in person signs in. Every call is about the caller and nobody else. */
export const readMySignIn = (context?: ApiCallContext): Promise<ApiResult<MySignIn>> =>
  callApi({ method: 'GET', path: '/me/sign-in', shape: MySignIn }, context);

export const putMyPassword = (
  body: MyPasswordBody,
  context?: ApiCallContext,
): Promise<ApiResult<MySignIn>> =>
  callApi({ method: 'PUT', path: '/me/password', body, shape: MySignIn }, context);

/** Has sign-in ask for the caller's own authenticator in the way an admin role needs. */
export const putMyTwoStep = (context?: ApiCallContext): Promise<ApiResult<MySignIn>> =>
  callApi({ method: 'PUT', path: '/me/two-step', shape: MySignIn }, context);

/** Google no longer opens the caller's account. */
export const deleteMyGoogle = (
  since: string,
  context?: ApiCallContext,
): Promise<ApiResult<MySignIn>> =>
  callApi({ method: 'DELETE', path: '/me/google', query: { since }, shape: MySignIn }, context);

export const deleteMyTwoStep = (context?: ApiCallContext): Promise<ApiResult<MySignIn>> =>
  callApi({ method: 'DELETE', path: '/me/two-step', shape: MySignIn }, context);
