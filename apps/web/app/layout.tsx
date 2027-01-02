import '@open-lms/maker-ui/font';
import type { ReactNode } from 'react';
import { KeepLanguage, LanguageProvider } from './_language/LanguageProvider';
import { LANGUAGES } from './_language/languages';
import { pageLanguage } from './_language/page-language';
import { Providers } from './providers';
import { installIcon } from './(learner)/_home/brand';
import { TabIcon } from './_brand/TabIcon';

export const metadata = { title: 'Learning' };
export const viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { language, isTheirs } = await pageLanguage();
  return (
    <html lang={language} dir={LANGUAGES[language].dir}>
      <body>
        <TabIcon install={installIcon()}>
          <LanguageProvider language={language}>
            {isTheirs ? <KeepLanguage language={language} /> : null}
            <Providers>{children}</Providers>
          </LanguageProvider>
        </TabIcon>
      </body>
    </html>
  );
}
