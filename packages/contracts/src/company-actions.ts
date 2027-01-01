/** What can happen to the company itself, as the audit log records it. */
export const COMPANY_ACTIONS = [
  'organisation.created',
  'organisation.setup_completed',
  'organisation.renamed',
  'organisation.closed',
  'organisation.reopened',
  'organisation.move_code_made',
  'organisation.move_connected',
  'organisation.move_paused',
  'organisation.move_finished',
  'organisation.move_canceled',
  'organisation.moved_here',
  'organisation.sign_in_service_set',
  'organisation.sign_in_service_removed',
  'organisation.account_released',
  'organisation.registration_changed',
  'organisation.registration_declined',
] as const;
