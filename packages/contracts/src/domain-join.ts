import { z } from 'zod';
import { CompanySignUpResponse } from './company-sign-up.js';
import { PEOPLE_LIMITS } from './people.js';

export const MAX_JOIN_DOMAINS = 10;

const settings = {
  enabled: z.boolean(),
  version: z.int().nonnegative(),
  domains: z.array(z.string().trim().min(1).max(253)).max(MAX_JOIN_DOMAINS),
};

export const DomainJoinChanges = z
  .strictObject(settings)
  .refine((change) => !change.enabled || change.domains.length > 0, {
    path: ['domains'],
    message: 'Add a work domain first.',
  });
export type DomainJoinChanges = z.infer<typeof DomainJoinChanges>;

export const DomainJoinSettings = z.object({
  ...settings,
  proof: z.string().min(1).max(100),
  available: z.boolean(),
});
export type DomainJoinSettings = z.infer<typeof DomainJoinSettings>;

// The API checks the mailbox and the ASCII form of the international domain before sending.
const address = z
  .string()
  .trim()
  .max(PEOPLE_LIMITS.email)
  .regex(/^[^+@\s]+@[^@\s]+$/);
export const DomainJoinBody = z.strictObject({ email: address });
export type DomainJoinBody = z.infer<typeof DomainJoinBody>;

/**
 * Longer than the code of a company sign-up. Any address at the domain may join, so a stranger can
 * guess at as many as they like. This length makes that hopeless without a block on wrong codes,
 * which a stranger could use to keep somebody out.
 */
export const JOIN_CODE_DIGITS = 10;
export const ConfirmDomainJoinBody = z.strictObject({
  id: CompanySignUpResponse.shape.id.toLowerCase(),
  code: z.string().regex(new RegExp(`^[0-9]{${JOIN_CODE_DIGITS}}$`)),
});
export type ConfirmDomainJoinBody = z.infer<typeof ConfirmDomainJoinBody>;

// Only after a correct code. Sign-in needs the same spelling of the address as the account.
export const DomainJoinResponse = z.object({
  outcome: z.enum(['created', 'existing', 'invite', 'unavailable']),
  email: address,
  signInPass: z.string().max(255).optional(),
});
export type DomainJoinResponse = z.infer<typeof DomainJoinResponse>;
