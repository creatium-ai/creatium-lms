import { type MeetingProviderId } from '@open-lms/contracts';
import { bigBlueButton } from './bigbluebutton.js';
import { type MeetingProvider } from './provider.js';

export const PROVIDERS: Record<MeetingProviderId, MeetingProvider> = {
  bigbluebutton: bigBlueButton,
};
