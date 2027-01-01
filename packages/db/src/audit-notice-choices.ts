import { oneOf } from './audit-roles.js';
import { NOTICE_CHANNELS, NOTICES } from './schema/muted-notices.js';

const ON_OFF = ['on', 'off'] as const;

export interface NoticeChoiceDetails {
  notice: (typeof NOTICES)[number];
  channel: (typeof NOTICE_CHANNELS)[number];
  choice: (typeof ON_OFF)[number];
}

/** Which notice a person turned on or off for themselves. */
export interface NoticeChoicesAudit {
  'person.notice_choice_changed': NoticeChoiceDetails;
}

export const NOTICE_CHOICES_DETAILS = {
  'person.notice_choice_changed': ({
    notice,
    channel,
    choice,
  }: NoticeChoiceDetails): NoticeChoiceDetails => ({
    notice: oneOf(NOTICES, notice, 'a notice'),
    channel: oneOf(NOTICE_CHANNELS, channel, 'a channel'),
    choice: oneOf(ON_OFF, choice, 'on or off'),
  }),
};

export const NOTICE_CHOICES_TARGETS = {
  'person.notice_choice_changed': 'person',
} as const satisfies Record<keyof NoticeChoicesAudit, string>;
