import { CompanySlug } from '@open-lms/contracts';
import { notFound, redirect } from 'next/navigation';

/** Goes to the company's own address, from one that people type under it from habit. */
export function toOwnAddress(typed: string): never {
  // No company has such a name, so it never leads to another site or to a page of the LMS itself.
  const company = CompanySlug.safeParse(typed.toLowerCase());
  if (!company.success) {
    notFound();
  }
  redirect(`/${company.data}`);
}
