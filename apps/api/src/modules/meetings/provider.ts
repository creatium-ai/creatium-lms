import { type Fetch } from '../../lti/tool-fetch.js';

/** A company's own server, with its secret open. Never logged and never answered. */
export interface MeetingServer {
  address: string;
  secret: string;
  /** Checks where the address leads, and follows no redirect. Stands in for the network in tests. */
  fetch: Fetch;
}

export interface Room {
  /** The same each time, so that everyone comes into one room. */
  id: string;
  name: string;
  /** Nobody is thrown out at the planned end. After this the server closes the room. */
  closesAt: Date;
}

/** All that a meeting server is told of a person. */
export interface Guest {
  name: string;
  moderates: boolean;
}

/** `refused`: the server does not know the secret. Anything else is `unreachable`. */
export type MeetingFailure = 'refused' | 'unreachable';
export class MeetingError extends Error {
  constructor(
    readonly reason: MeetingFailure,
    /** For the log: a code of the server or of the network, never an address. */
    readonly code: string,
  ) {
    super(`the meeting server failed: ${reason}`);
    this.name = 'MeetingError';
  }
}

/** What another kind of meeting server would have to do as well. */
export interface MeetingProvider {
  /** Proves the address and the secret, and makes nothing. */
  check: (server: MeetingServer) => Promise<void>;
  /** Makes the room unless it is there, without recording. */
  open: (server: MeetingServer, room: Room) => Promise<(guest: Guest) => string>;
}
