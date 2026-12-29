'use client';

import { useState } from 'react';
import type { SaveResult } from '../_actions/change';

const isUncertain = ({ kind }: SaveResult): boolean => kind === 'unreachable' || kind === 'failed';

/**
 * The category the course is known to have, which tells one the author chose from one left alone.
 * After a save of another one that got no answer, the server has to look before it is sent again.
 */
export function useShownCategory(opened: string, openedAt: string) {
  const [shown, setShown] = useState(opened);
  const [isLost, setIsLost] = useState(false);
  const know = (category: string) => {
    setShown(category);
    setIsLost(false);
  };
  const hear = (result: SaveResult, sent: string) => {
    if (result.kind === 'saved') {
      know(sent);
    } else if (result.kind === 'category_moved') {
      know(result.category);
    } else if (isUncertain(result) && sent !== shown) {
      setIsLost(true);
    }
  };
  return { asked: { shownCategory: shown, unansweredSince: isLost ? openedAt : undefined }, hear };
}
