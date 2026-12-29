import { useEffect, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { choose, decide, update, type Home } from './home';
import { setupAddress, setupLink } from './address';
import { restoreSite, type Site } from './company';
import { ConfirmScreen, FindScreen } from './Screens';
import { useLook } from './look';
import { Learner } from './Learner';

const key = 'lms.home';

declare const process: { env: { EXPO_PUBLIC_LMS_URL?: string } };
const work = setupAddress(process.env.EXPO_PUBLIC_LMS_URL);
const empty: Home = { site: null, opened: false };

function useHome() {
  const [home, setHome] = useState<Home>();
  useEffect(() => {
    let active = true;
    const ready = Promise.all([
      AsyncStorage.getItem(key).catch(() => null),
      Linking.getInitialURL().catch(() => null),
    ]).then(([json, raw]) => {
      if (active) {
        const site = restoreSite(json);
        setHome(choose({ site, opened: !!site }, setupLink(raw ?? null), work));
      }
    });
    const sub = Linking.addEventListener('url', ({ url }) => {
      void ready.then(() => {
        if (active) {
          setHome((last) => choose(last ?? empty, setupLink(url), work));
        }
      });
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  const saved = home?.opened && home.site;
  useEffect(() => {
    if (saved) {
      void AsyncStorage.setItem(key, JSON.stringify(saved)).catch(() => {
        Alert.alert('Your LMS could not be saved.');
      });
    }
  }, [saved]);
  return { home, setHome };
}

export function App() {
  const { home, setHome } = useHome();
  const site = home?.site;
  function save(next: Site, opened = false) {
    setHome((last) => last && update(last, next, opened));
  }
  useLook(site, save);
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style="dark" />
      {home?.site === null && !home.pending && (
        <FindScreen work={work} open={(address) => setHome(choose(empty, address, work))} />
      )}
      {site && (
        <Learner
          key={site.address}
          site={site}
          save={save}
          reset={home.opened ? undefined : () => setHome(empty)}
        />
      )}
      {home?.pending && (
        <ConfirmScreen
          address={home.pending}
          answer={(open) => setHome((last) => last && decide(last, open))}
        />
      )}
    </SafeAreaProvider>
  );
}
