import { AdminIcon } from '../../../_ui/AdminIcon';
import { useEffect, useState } from 'react';
import type { Draft } from './draft';
import * as S from './styles';

export function Preview({ draft }: { draft: Draft }) {
  const [now, update] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => update(new Date());
    tick();
    const timer = setInterval(tick, 30000);
    return () => clearInterval(timer);
  }, []);
  const at = draft.later && draft.local ? new Date(draft.local) : now;
  return (
    <S.Preview aria-label="Notification preview">
      {at?.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
      <time>
        {at?.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).split(' ')[0]}
      </time>
      <S.Sample>
        <span>
          <AdminIcon name="bookOpen" size={22} />
        </span>
        <div>
          <small>now</small>
          <strong>{draft.title.trim() || 'Title'}</strong>
          {draft.message.trim() || 'Message'}
        </div>
      </S.Sample>
    </S.Preview>
  );
}
