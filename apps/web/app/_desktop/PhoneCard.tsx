import { PhoneCode } from '../_phone/Code';
import { PHONE_COPY as COPY } from '../_phone/copy';
import s from './phone-card.module.css';

export function PhoneCard({ address }: { address: string }) {
  return (
    <div className={s.card}>
      <div>
        <h2>{COPY.title}</h2>
        <p>{COPY.how}</p>
      </div>
      <PhoneCode address={address} />
    </div>
  );
}
