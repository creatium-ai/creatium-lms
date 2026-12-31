import { randomUUID } from 'node:crypto';
import { DEFAULTS } from '../reminders/policy.mjs';
import { name } from '../brand.mjs';
const day = 86400000;
const id = randomUUID();
const address = 'https://learn.example.com/';
const rows = ['Fire safety basics', 'Lifting safely', 'Code of conduct'].map((title, index) => ({
  key: randomUUID(),
  title,
  started: index === 0,
  reminder: null,
  due: (Math.floor(Date.now() / day) + [1, -7, 2][index]) * day - 1,
  cover: ['two-people-plans', 'notebook-window', 'laptop-window'][index],
}));
const data = {
  address,
  name,
  id,
  rows: rows.map((row) => ({
    enrolmentId: row.key,
    course: { id: row.key },
    available: true,
    state: 'in_progress',
    dueAt: new Date(row.due).toISOString(),
  })),
};
const site = {
  data,
  session: { cookies: { get: async () => [] } },
  label: () => name,
  monitor: {
    preferences: () => ({ ...DEFAULTS, enabled: true }),
    list: async () => rows,
    refresh: async () => {},
  },
};

export { address, data, rows, site };
