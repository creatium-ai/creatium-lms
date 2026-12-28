import '@open-lms/maker-ui/font';
import type { ReactNode } from 'react';
import { Providers } from './providers';
import { installIcon } from './(learner)/_home/brand';
import { TabIcon } from './_brand/TabIcon';

export const metadata = { title: 'Learning' };
export const viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <TabIcon install={installIcon()}>
          <Providers>{children}</Providers>
        </TabIcon>
      </body>
    </html>
  );
}
