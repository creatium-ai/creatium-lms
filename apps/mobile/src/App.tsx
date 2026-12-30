import { useEffect, useState, type ComponentProps } from 'react';
import { Alert, Linking, View } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useNetworkState } from 'expo-network';
import { cancel, checked, choose, decide, empty, retrySetup, update, type Home } from './home';
import { setupAddress, setupLink } from './address';
import { restoreSite, type Site } from './company';
import { Brand } from './brand';
import { ConfirmScreen, FindScreen, SwitchScreen } from './Screens';
import { useLook } from './look';
import { Learner } from './Learner';
import { styles as s } from './tokens';

const key = 'lms.home';
type Open = (address: string) => void;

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

function useOffline() {
  const { isConnected, isInternetReachable } = useNetworkState();
  return isConnected === false || isInternetReachable === false;
}

/** The LMS in use, with the way to another one over it. The one in use stays until another opens. */
function Current(props: Omit<ComponentProps<typeof Learner>, 'change'> & { open: Open }) {
  const { open, under, ...learner } = props;
  const [switching, setSwitching] = useState(false);
  function choose(address: string) {
    setSwitching(false);
    open(address);
  }
  return (
    <View
      style={s.fill}
      accessibilityElementsHidden={under}
      importantForAccessibility={under ? 'no-hide-descendants' : 'auto'}
    >
      <Learner {...learner} under={under || switching} change={() => setSwitching(true)} />
      {switching && <SwitchScreen work={work} open={choose} close={() => setSwitching(false)} />}
    </View>
  );
}

function useApp() {
  const { home, setHome } = useHome();
  const site = home?.site;
  const offline = useOffline();
  function save(next: Site, page = false) {
    setHome((last) => last && update(last, next, page, offline));
  }
  function open(address: string) {
    setHome((last) => choose(last ?? empty, address, work));
  }
  function checkActive(slug?: string) {
    setHome((last) => (last?.checking ? checked(last, slug, work) : last));
  }
  useLook(offline || home?.restoring ? undefined : home, save, () => {
    setHome((last) =>
      last && !last.opened && last.site?.address === site?.address
        ? { ...last, failed: true }
        : last,
    );
  });
  const setup =
    home && !home.opened
      ? {
          failed: home.failed,
          retry: () => setHome((last) => last && retrySetup(last)),
        }
      : undefined;
  return { home, setHome, site, offline, save, open, setup, checkActive };
}

function pages(app: ReturnType<typeof useApp>) {
  const { home, setHome, site, offline, save, open, setup, checkActive } = app;
  const slot = home?.slot ?? 0;
  const leave =
    setup && !home?.restoring ? () => setHome((last) => last && cancel(last)) : undefined;
  const layers = [
    [home?.previous, home?.previousEntry, slot - 1],
    [site, home?.entry, slot],
  ] as const;
  return layers.map(
    ([each, entry, index]) =>
      each && (
        <View key={index + ':' + (entry ?? each.address)} style={s.layer}>
          <Brand value={each.color}>
            <Current
              site={each}
              entry={entry}
              setup={each === site ? setup : undefined}
              under={each !== site}
              checkActive={home?.checking && each === site ? checkActive : undefined}
              leave={leave}
              save={each === site ? save : () => {}}
              {...{ offline, open }}
            />
          </Brand>
        </View>
      ),
  );
}

export function App() {
  const app = useApp();
  const { home, setHome, open } = app;
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style="dark" />
      {home?.site === null && !home.pending && <FindScreen work={work} open={open} />}
      {/* The LMS in use stays as it is under a new one, until that one opens. */}
      {pages(app)}
      {home?.pending && (
        <ConfirmScreen
          address={home.pending}
          answer={(open) => setHome((last) => last && decide(last, open))}
        />
      )}
    </SafeAreaProvider>
  );
}
