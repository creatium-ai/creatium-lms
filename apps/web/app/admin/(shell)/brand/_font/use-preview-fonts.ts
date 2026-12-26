'use client';

import { useEffect, useState } from 'react';
import { FontProblem, readFont } from './font-file';

export const STYLES = ['Regular', 'Bold', 'Italic'] as const;
export type Style = (typeof STYLES)[number];
type Choice = { name: string; face: FontFace };
export type Fonts = Partial<Record<Style, Choice>>;

async function loadFace(file: File, style: Style): Promise<Choice> {
  const bytes = await readFont(file);
  const face = new FontFace(`Preview-${crypto.randomUUID()}`, bytes, {
    weight: style === 'Bold' ? '700' : '400',
    style: style === 'Italic' ? 'italic' : 'normal',
  });
  await face.load();
  return { name: file.name, face };
}

function useFace(choice?: Choice): void {
  useEffect(() => {
    if (!choice) {
      return;
    }
    document.fonts.add(choice.face);
    return () => {
      document.fonts.delete(choice.face);
    };
  }, [choice]);
}

function without(fonts: Fonts, style: Style): Fonts {
  const next = { ...fonts };
  delete next[style];
  return next;
}

/** A choice stays local to this card, including when someone publishes other Brand changes. */
export function usePreviewFonts() {
  const [fonts, setFonts] = useState<Fonts>({});
  const [pending, setPending] = useState<Style>();
  const [error, setError] = useState<string>();
  useFace(fonts.Regular);
  useFace(fonts.Bold);
  useFace(fonts.Italic);

  async function choose(style: Style, file: File) {
    setError(undefined);
    setPending(style);
    try {
      const choice = await loadFace(file, style);
      setFonts((old) => ({ ...old, [style]: choice }));
    } catch (reason) {
      setError(
        reason instanceof FontProblem
          ? reason.message
          : 'This font could not be read. Try another file.',
      );
    } finally {
      setPending(undefined);
    }
  }

  function remove(style: Style) {
    setError(undefined);
    setFonts((old) => without(old, style));
  }

  return { fonts, pending, error, choose, remove };
}
