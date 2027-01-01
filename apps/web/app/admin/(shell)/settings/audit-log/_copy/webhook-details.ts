/** What the audit log says of a webhook. Only the host of its address is ever recorded. */
export const WEBHOOK_FIELDS: Readonly<Record<string, string>> = {
  address: 'address',
  events: 'events',
  nameAndEmail: 'names and emails',
  sending: 'on or off',
};

export const WEBHOOK_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  webhookHost: ([host]) => `Server: ${host}`,
  previousWebhookHost: ([host]) => `Server before: ${host}`,
  nameAndEmail: ([sent]) => `Names and emails: ${sent === 'on' ? 'sent' : 'not sent'}`,
  sending: ([isOn]) => `Turned ${isOn}`,
};
