import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

const THEME = new URL('../../deploy/keycloak/themes/open-lms/login/', import.meta.url);
export const readTheme = (path: string): string => readFileSync(new URL(path, THEME), 'utf8');

/** What Keycloak's own stylesheets, PatternFly's, do to the parts that place the card. */
const PATTERNFLY = `
  *, ::before, ::after { box-sizing: border-box; }
  body, h1 { margin: 0; }
  .pf-v5-c-login { display: flex; align-items: center; justify-content: center; }
  .pf-v5-c-login__container { width: 100%; grid-template-areas: 'header' 'main'; }
  .pf-v5-c-login__header { grid-area: header; }
  .pf-v5-c-login__main { grid-area: main; align-self: start; }
  .pf-v5-c-input-group { display: flex; }
  .pf-v5-c-input-group__item { position: relative; display: flex; }
  .pf-v5-c-input-group__item.pf-m-fill { flex: 1 1 auto; min-width: 0; }
  .pf-v5-c-form-control { position: relative; display: grid; width: 100%; }
  .pf-v5-c-form-control > input { width: 100%; border: 0; }
  .pf-v5-c-alert { display: grid; grid-template-columns: max-content 1fr; padding: 16px; }
`;

/** The name or logo and the lines under it, which every page has above its card. */
function header(): string {
  const [, text = ''] =
    /^loginTitleHtml=(.*)$/m.exec(readTheme('messages/messages_en.properties')) ?? [];
  return text.replace('{0}', 'Northwind');
}

/**
 * A page of Keycloak in the sign-in theme, without a Keycloak: the frame every page has, around
 * `body`. Only the place and size of the card are true to the real page. `head` is for its scripts.
 */
export const keycloakPage = (body: string, head = ''): string => `<!doctype html>
    <html class="login-pf" lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Sign in</title>
        <style>${PATTERNFLY}</style>
        <style>${readTheme('resources/css/open-lms.css')}</style>
        ${head}
      </head>
      <body>
        <div class="pf-v5-c-login"><div class="pf-v5-c-login__container">
          <header id="kc-header" class="pf-v5-c-login__header">
            <div id="kc-header-wrapper">${header()}</div>
          </header>
          <main class="pf-v5-c-login__main">
            <div class="pf-v5-c-login__main-header"><h1 id="kc-page-title">Sign in</h1></div>
            <div class="pf-v5-c-login__main-body">${body}</div>
          </main>
        </div></div>
      </body>
    </html>`;

export const showKeycloakPage = (page: Page, body: string): Promise<void> =>
  page.setContent(keycloakPage(body));
