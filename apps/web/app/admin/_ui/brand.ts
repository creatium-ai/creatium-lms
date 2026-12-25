/** What an install is called until it has a name of its own (`LMS_NAME`). */
export const PRODUCT_NAME = 'Your LMS';
export const ADMIN_TITLE = `${PRODUCT_NAME} admin`;
/** The browser tab of an admin page: the company's own name once it has one. */
export const adminTabTitle = (page: string, company: string | null): string =>
  `${page} · ${company ?? PRODUCT_NAME} admin`;
/** The phone bar's words on a page no menu entry owns. */
export const ADMIN_BAR_NAME = 'Admin';
