import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { own, PLACE } from './person-tables.js';
import { type GivenTable } from './types.js';

/** What the webhooks of the company keep about a person. */
export const WEBHOOK_TABLES: readonly GivenTable[] = [
  {
    table: schema.webhookSubjects,
    time: schema.webhookSubjects.createdAt,
    file: 'services',
    as: 'webhook_ids',
    why: 'the made-up ids other systems of the company know them by',
    gives: columns('subject created_at'),
    leaves: [...PLACE, 'webhook_id'],
    whose: own,
  },
  {
    table: schema.webhookDeliveries,
    time: schema.webhookDeliveries.createdAt,
    file: 'services',
    as: 'webhooks',
    why: 'what another system of the company was told, with an id for the person',
    gives: columns('event course_title state happened_at created_at ended_at'),
    leaves: columns(
      `id organisation_id webhook_id user_id course_id certificate_id tries send_at http_status
       failure`,
    ),
    whose: own,
  },
];
