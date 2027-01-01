export interface Registration {
  enabled: boolean;
  /** An admin says yes to each person first. */
  needsApproval: boolean;
  /** In lower case, without the @. */
  domains: string[];
  /** One more after each change. */
  revision: number;
}

/** What a company has until an admin chooses. */
export const NO_REGISTRATION: Registration = {
  enabled: false,
  needsApproval: true,
  domains: [],
  revision: 0,
};

/** `own_sign_in`: its people come in through its own sign-in service, so nobody joins beside it. */
export type RegistrationRefusal = 'not_allowed' | 'changed' | 'own_sign_in' | 'busy';
export type RegistrationOutcome =
  { ok: true; registration: Registration } | { ok: false; refused: RegistrationRefusal };

/** Somebody who proved their address and waits for an admin. */
export interface WaitingToJoin {
  id: string;
  email: string;
  askedAt: Date;
}
