const created = 'notification.created';
const removed = 'notification.deleted';
const reminder = 'notification.reminded';
const saved = 'notification_group.saved';
const renamed = 'notification_group.renamed';
const deleted = 'notification_group.deleted';
const notice = 'notification';
const group = 'notification_group';
type Name = { name: string };
function onlyName({ name }: Name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 60) {
    throw new Error('Expected a group name');
  }
  return { name };
}
export interface Title {
  title: string;
}
export interface NotificationAudit {
  [reminder]: Title;
  [saved]: Name;
  [renamed]: Name;
  [deleted]: Name;
  [created]: Title;
  [removed]: Title;
}

function onlyTitle({ title }: Title) {
  if (typeof title !== 'string' || !title || title.length > 80) {
    throw new Error('Expected a notification title');
  }
  return { title };
}

export const details = {
  [saved]: onlyName,
  [renamed]: onlyName,
  [deleted]: onlyName,
  [reminder]: onlyTitle,
  [created]: onlyTitle,
  [removed]: onlyTitle,
};
export const targets = {
  [created]: notice,
  [removed]: notice,
  [reminder]: notice,
  [saved]: group,
  [renamed]: group,
  [deleted]: group,
} as const;
