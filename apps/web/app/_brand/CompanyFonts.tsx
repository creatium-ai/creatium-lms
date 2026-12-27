'use client';

import GlobalStyles from '@mui/material/GlobalStyles';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { pageLms } from '../_lms/page-lms';
import { loadFamily, type Installed } from './font-files';

type Loaded = { fonts: Installed; failed: boolean };
interface CompanyFonts extends Loaded {
  company: string;
  busy: boolean;
  reload: () => void;
}
const Context = createContext<CompanyFonts | null>(null);
export const useCompanyFonts = () => useContext(Context);
export const familyOf = (face?: FontFace) =>
  face && `"${face.family}", "Inter Variable", Inter, sans-serif`;

function useInstalled(company: string) {
  const [state, setState] = useState<Loaded>({ fonts: {}, failed: false });
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const done = (result: Loaded) => {
      if (!signal.aborted) {
        setState(pageLms() === company ? result : { fonts: {}, failed: true });
        setBusy(false);
      }
    };
    void loadFamily(company, signal).then(done, () => done({ fonts: {}, failed: true }));
    return () => controller.abort();
  }, [company, revision]);
  const reload = () => {
    setBusy(true);
    setRevision((n) => n + 1);
  };
  return { ...state, company, busy, reload };
}

/** Never cache a family across a company switch, even when two uploads share a filename. */
export function CompanyFontScope({ company, children }: { company: string; children: ReactNode }) {
  const value = useInstalled(company);
  const family = familyOf(value.fonts.Regular);
  useEffect(() => {
    const installed = Object.values(value.fonts).filter((face): face is FontFace => !!face);
    for (const face of installed) {
      document.fonts.add(face);
    }
    return () => {
      for (const face of installed) {
        document.fonts.delete(face);
      }
    };
  }, [value.fonts]);
  return (
    <Context.Provider value={value}>
      {family && (
        <GlobalStyles
          styles={{
            // Paper and Studio set a font on their shell instead of inheriting the body's.
            'html body': { '--font': family },
            'html body,body input,body textarea,body select,body button': { fontFamily: family },
          }}
        />
      )}
      {children}
    </Context.Provider>
  );
}
