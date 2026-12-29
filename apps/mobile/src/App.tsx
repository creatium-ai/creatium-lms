import { useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { accept } from './address';
import { restoreSite, type Site } from './company';
import { FindScreen } from './Screens';
import { useLook } from './look';
import { Learner } from './Learner';

const key = 'lms.home';

function ask(address: string) {
  return new Promise<boolean>((resolve) => {
    Alert.alert('Open ' + new URL(address).host + '?', address, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Open', onPress: () => resolve(true) },
    ]);
  });
}

function remember(next: Site) {
  void AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {
    Alert.alert('Your LMS could not be saved.');
  });
}

function useHome() {
  const [site, setSite] = useState<Site | null>();
  const saved = useRef<Site | null>(null);
  function save(next: Site) {
    saved.current = next;
    setSite(next);
    remember(next);
  }

  useEffect(() => {
    let active = true;
    async function invite(raw: string | null | undefined) {
      const address = await accept(raw, saved.current?.address, ask);
      if (active && address) {
        save({ address });
      }
    }
    let queue = Promise.all([
      AsyncStorage.getItem(key).catch(() => null),
      Linking.getInitialURL().catch(() => null),
    ]).then(([json, raw]) => {
      if (active) {
        saved.current = restoreSite(json);
        setSite(saved.current);
        return invite(raw);
      }
    });
    const sub = Linking.addEventListener('url', ({ url }) => {
      queue = queue.then(() => invite(url));
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return { site, save };
}

export function App() {
  const { site, save } = useHome();
  useLook(site, save);
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style="dark" />
      {site === null && <FindScreen open={(address) => save({ address })} />}
      {site && <Learner key={site.address} site={site} save={save} />}
    </SafeAreaProvider>
  );
}
