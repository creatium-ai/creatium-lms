import { CompanyMessage } from './message';

export default function Missing() {
  return <CompanyMessage kind="address_not_found" />;
}
