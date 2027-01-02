/** Said before the first message, and in every conversation. */
export const WHO_READS =
  'Admins can’t open your messages. They only see a message that one of you reports, with up to five before it.';
export const TITLE = 'Messages';
export const NEW = 'New message';
export const NO_NAME = 'Someone';
export const nameOf = ({ name }: { name: string | null }): string => name ?? NO_NAME;
export const LIMIT = 'That was a lot at once. Try again later.';
export const FAILED = 'That did not work. Try again.';
