export const path = '/admin/settings/notifications';
export const heading = 'Notifications';
export const write = 'New notification';
export const future = 'Choose a future date and time within 90 days.';
export const uncertain = 'We could not tell if it was sent. Check the list before trying again.';

const errors: Record<string, string> = {
  limit:
    'Your company has reached its daily limit of 20 notifications. Try again after midnight UTC.',
  past: future,
  invalid: 'Check the title, message, audience, and time.',
  not_found: 'That team or course is no longer available. Choose another.',
  forbidden: 'You no longer have permission to send notifications.',
  signed_out: 'Sign in again to send this notification.',
};

export const errorText = (kind: string) => errors[kind] ?? uncertain;
