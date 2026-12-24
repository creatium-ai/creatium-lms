import type { JSX } from 'react';
import type { Coach } from '../../_home/model';
import { TalkButton } from './parts';
import styles from './home.module.css';

/** One quiet row. All of it opens the coach, once there is one to open. */
export function HomeCoach({ coach }: { coach: Coach }): JSX.Element {
  const { name, image, href } = coach;
  return (
    <section className={styles.coach} aria-label="Your coach" data-open={href !== null}>
      <span className={styles.face}>
        {image === null ? (
          <span aria-hidden="true">{name.charAt(0)}</span>
        ) : (
          <img src={image} alt={name} />
        )}
      </span>
      {href === null ? <b>{name}</b> : null}
      <TalkButton coach={coach} className={styles.talk} />
    </section>
  );
}
