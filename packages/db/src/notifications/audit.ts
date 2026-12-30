const created = 'notification.created';
const removed = 'notification.deleted';
export interface Title {
  title: string;
}
export interface NotificationAudit {
  [created]: Title;
  [removed]: Title;
}

function onlyTitle({ title }: Title) {
  if (typeof title !== 'string' || !title || title.length > 80) {
    throw new Error('Expected a notification title');
  }
  return { title };
}

export const details = { [created]: onlyTitle, [removed]: onlyTitle };
export const targets = { [created]: 'notification', [removed]: 'notification' };
