import { useEffect, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { choose, decide, empty, recovery, update, type Home } from './home';
import { setupAddress, setupLink } from './address';
import { restoreSite, type Site } from './company';
import { ConfirmScreen, FindScreen } from './Screens';
import { useLook } from './look';
import { Learner } from './Learner';

const key = 'lms.home';

declare const process: { env: { EXPO_PUBLIC_LMS_URL?: string } };
const work = setupAddress(process.env.EXPO_PUBLIC_LMS_URL);

function forget() {
  void AsyncStorage.removeItem(key).catch(() => Alert.alert('Your LMS could not be forgotten.'));
}

async function readSite() {
  const json = await AsyncStorage.getItem(key).catch(() => null);
  const site = restoreSite(json);
  if (json !== null && !site) {
    forget();
  }
  return site;
}

function incoming(raw: string | null) {
  const address = setupLink(raw);
  if (!address && raw?.startsWith('yourlms://setup')) {
    Alert.alert('This code does not open an LMS.');
  }
  return address;
}

function useHome() {
  const [home, setHome] = useState<Home>();
  useEffect(() => {
    let active = true;
    const ready = Promise.all([readSite(), Linking.getInitialURL().catch(() => null)]).then(
      ([site, raw]) => {
        if (active) {
          setHome(choose({ site, opened: !!site }, incoming(raw ?? null), work));
        }
      },
    );
    const sub = Linking.addEventListener('url', ({ url }) => {
      void ready.then(() => {
        if (active) {
          const address = incoming(url);
          setHome((last) => choose(last ?? empty, address, work));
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
          reset={recovery(home, work, forget, setHome)}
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
