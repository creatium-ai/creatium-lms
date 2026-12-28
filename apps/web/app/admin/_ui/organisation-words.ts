/** What an audit record says was done to the company or its job titles. */
export const ORGANISATION_DID: Readonly<Record<string, string>> = {
  'job_role.created': 'created',
  'job_role.renamed': 'renamed',
  'organisation.created': 'created',
  'organisation.closed': 'closed',
  'organisation.reopened': 'reopened',
  'organisation.setup_completed': 'completed setup for',
  'organisation.renamed': 'changed the name of',
  'organisation.move_code_made': 'made a move code for',
  'organisation.move_connected': 'connected a new server to',
  'organisation.move_paused': 'paused',
  'organisation.move_finished': 'finished the move of',
  'organisation.move_canceled': 'canceled the move of',
  'organisation.moved_here': 'finished moving',
  'organisation.sign_in_service_set': 'set a sign-in service for',
  'organisation.sign_in_service_removed': 'removed a sign-in service of',
  'organisation.account_released': 'released a sign-in account of',
};
