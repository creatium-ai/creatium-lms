'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { DEFAULT_ICON } from './default-icon';
import { fitsTab } from './tab-logo';

const SIZE = 64;
const IconContext = createContext<((url: string | null) => void) | null>(null);

const InstallIcon = createContext(DEFAULT_ICON);
export const useInstallIcon = () => useContext(InstallIcon);

/** Leave the current tab alone until a replacement is ready. */
function usePicture(
  address: string | null,
  apply: ((url: string | null) => void) | null,
  square = false,
) {
  useEffect(() => {
    if (!address || !apply) {
      return;
    }
    let active = true;
    const image = new Image();
    image.src = address;
    void image
      .decode()
      .then(() => {
        if (active) {
          apply(square ? squareIcon(image) : address);
        }
      })
      .catch(() => {
        // The image could not be decoded or drawn. Keep the current icon.
      });
    return () => {
      active = false;
    };
  }, [address, apply, square]);
}

/** One tab icon for all routes, including pages outside the two signed-in shells. */
export function TabIcon({
  children,
  install = null,
}: {
  children: ReactNode;
  install?: string | null;
}) {
  const [loaded, setLoaded] = useState<string | null>(null);
  usePicture(install, setLoaded);
  const fallback = install && loaded ? loaded : DEFAULT_ICON;
  const [icon, setIcon] = useState<string | null>(null);
  return (
    <IconContext.Provider value={setIcon}>
      <link rel="icon" href={icon ?? fallback} />
      <InstallIcon.Provider value={fallback}>{children}</InstallIcon.Provider>
    </IconContext.Provider>
  );
}

/**
 * Fit the authenticated logo inside a transparent square without stretching it. Nothing for a wide
 * or a high one, so the tab keeps the icon it has without a logo.
 */
function squareIcon(image: HTMLImageElement): string | null {
  if (!fitsTab(image)) {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d');
  if (!context) {
    return null;
  }
  const scale = SIZE / Math.max(image.naturalWidth, image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  context.drawImage(image, (SIZE - width) / 2, (SIZE - height) / 2, width, height);
  return canvas.toDataURL('image/png');
}

/** The existing logo URL changes with each publish. Never apply a previous session's result. */
export function OrganizationIcon({ logo, icon }: { logo: string | null; icon?: string | null }) {
  const setIcon = useContext(IconContext);
  const source = icon ?? logo;
  usePicture(source, setIcon, !icon);
  // Reset on removal or on leaving this company, never while a new version is loading.
  const hasIcon = !!icon;
  useEffect(() => {
    if (!hasIcon) {
      setIcon?.(null);
    }
  }, [hasIcon, setIcon]);
  const hasPicture = !!source;
  useEffect(() => {
    if (hasPicture && setIcon) {
      return () => setIcon(null);
    }
  }, [hasPicture, setIcon]);
  return null;
}
