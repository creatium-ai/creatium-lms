import 'server-only';
import {
  ApproveJoinResponse,
  CheckJoinResponse,
  CompanyRegistration,
  JoinCompanyResponse,
  WaitingToJoinList,
  type CheckJoinBody,
  type CompanyRegistrationBody,
  type JoinCompanyBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult } from './admin-call';
import { askPublic, NOT_HERE } from './ask-public';
import type { ApiResult as PublicResult } from './call';
import { companyAddresses } from './company';

const SETTINGS = '/company-registration';
const WAITING = `${SETTINGS}/requests`;
const one = (id: string): string => `${WAITING}/${encodeURIComponent(id)}`;

/** Who may join by themselves, for an admin. */
export const fetchRegistration = (): Promise<ApiResult<CompanyRegistration>> =>
  callAdminApi({ path: SETTINGS, shape: CompanyRegistration });

export const saveRegistration = (
  body: CompanyRegistrationBody,
): Promise<ApiResult<CompanyRegistration>> =>
  callAdminApi({ method: 'PUT', path: SETTINGS, body, shape: CompanyRegistration });

export const fetchWaiting = (): Promise<ApiResult<WaitingToJoinList>> =>
  callAdminApi({ path: WAITING, shape: WaitingToJoinList });

export const approveJoin = (id: string): Promise<ApiResult<ApproveJoinResponse>> =>
  callAdminApi({ method: 'POST', path: `${one(id)}/approve`, shape: ApproveJoinResponse });

// The API answers with no body, which reads as null.
export const declineJoin = (id: string): Promise<ApiResult<null>> =>
  callAdminApi({ method: 'DELETE', path: one(id), shape: z.null() });

/** The next two are for somebody who is not signed in. */
export async function askToJoin(body: JoinCompanyBody): Promise<PublicResult<JoinCompanyResponse>> {
  return companyAddresses() ? askPublic('/join-company', JoinCompanyResponse, body) : NOT_HERE;
}

export async function checkJoin(body: CheckJoinBody): Promise<PublicResult<CheckJoinResponse>> {
  return companyAddresses() ? askPublic('/join-company/check', CheckJoinResponse, body) : NOT_HERE;
}
