import process from 'node:process';

export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3000);
/** The same web app with LMS_FRONT_PAGE on. */
export const FRONT_PAGE_PORT = WEB_PORT + 1;
export const FRONT_PAGE_URL = `http://localhost:${FRONT_PAGE_PORT}`;
