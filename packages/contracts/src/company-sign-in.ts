import { z } from 'zod';
import { Brand } from './brand.js';
import { AppLanguage } from './languages.js';

/** A company address shares the first part of its path with the rest of the site. */
export const RESERVED_COMPANY_SLUGS: ReadonlySet<string> = new Set([
  // Web routes and public files.
  '_next',
  'admin',
  'admin-api',
  'analytics',
  'api',
  'auth',
  'coach',
  'connections',
  'connectors',
  'courses',
  'entry',
  'health',
  'invite',
  'learner',
  'learner-api',
  'maker-icon.svg',
  'play',
  'settings',
  'sitemap.xml',
  'llms.txt',
  'llms-full.txt',
  'install-prompt.txt',
  'skills',
  // Routes served by the HTTPS proxy.
  '.well-known',
  'cmi5',
  'lti',
  'mcp',
  'move',
  'realms',
  'resources',
  'robots.txt',
  's',
  'scim',
  'xapi',
  // Public API paths.
  'companies',
  'media',
  'ready',
  // Names kept for the site.
  'about',
  'account',
  'app',
  'assets',
  'billing',
  'contact',
  'docs',
  'help',
  'login',
  'pricing',
  'privacy',
  'public',
  'security',
  'sign-in',
  'sign-up',
  'signin',
  'signup',
  'start',
  'static',
  'status',
  'support',
  'terms',
  'www',
]);

export const CompanySlug = z
  .string()
  .min(3)
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .refine((slug) => !RESERVED_COMPANY_SLUGS.has(slug), 'The site already uses this address');
export type CompanySlug = z.infer<typeof CompanySlug>;

/** Only the details a visitor can see before signing in. */
export const CompanySignIn = Brand.pick({
  look: true,
  logo: true,
  icon: true,
  signIn: true,
}).extend({
  name: z.string(),
  /** Its people sign in through a service of its own, so Google is not offered there. */
  ownSignIn: z.literal(true).optional(),
  /** People with a work address may join by themselves. Which addresses is not said. */
  joining: z.literal(true).optional(),
  /** Left out until the company chose one. */
  language: AppLanguage.optional().catch(undefined),
});
export type CompanySignIn = z.infer<typeof CompanySignIn>;
