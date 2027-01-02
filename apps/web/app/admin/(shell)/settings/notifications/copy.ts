export const path = '/admin/settings/notifications';
export const heading = 'Notifications';
export const write = 'New notification';
export const future = 'Choose a future date and time within 90 days.';
export const uncertain = 'We could not tell if it was sent. Check the list before trying again.';

export const errors: Partial<Record<string, string>> = {
  limit:
    'Your company has reached its daily limit of 20 notifications. Try again after midnight UTC.',
  past: future,
  invalid: 'Check the title, message, audience, and time.',
  not_found: 'Check the audience and any linked course. One may have changed.',
  forbidden: 'You no longer have permission to send notifications.',
  signed_out: 'Sign in again to send this notification.',
};
export const choose = 'Choose people';
export const how = 'How it went';
export const save = 'Save as a group';
/** Such as "Friday, January 8 at 9:00 AM (Asia/Kolkata)", in the reader's own time. */
export function momentOf(time: string) {
  const at = new Date(time);
  const day = at.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const hour = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day} at ${hour} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`;
}
export const countPeople = (count: number) => (count === 1 ? '1 person' : `${count} people`);
