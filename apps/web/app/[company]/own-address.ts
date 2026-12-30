import { CompanySlug } from '@open-lms/contracts';
import { notFound, redirect } from 'next/navigation';

/** The company that was meant. Not found for a name that no company can have. */
export function ownAddress(typed: string): string {
  // No company has such a name, so it never leads to another site or to a page of the LMS itself.
  const company = CompanySlug.safeParse(typed.toLowerCase());
  return company.success ? company.data : notFound();
}

/** Goes to the company's own address, from one that people type under it from habit. */
export function toOwnAddress(typed: string): never {
  redirect(`/${ownAddress(typed)}`);
}
