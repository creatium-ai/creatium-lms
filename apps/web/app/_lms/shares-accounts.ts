import 'server-only';
import { companyAddresses } from '../_api/company';

/** One account can be in several LMSs here. The API goes by the same two settings. */
export const sharesAccounts = (): boolean =>
  companyAddresses() && process.env.COMPANY_SIGN_UP === 'true';
