import 'server-only';
import { companyAddresses } from '../_api/company';

/**
 * Companies sign themselves up here, so an invite may be a person's second. The API then takes it
 * or says why not: whether one account can be in several LMSs is a setting of the API alone.
 */
export const sharesAccounts = (): boolean =>
  companyAddresses() && process.env.COMPANY_SIGN_UP === 'true';
