import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Modal, View } from 'react-native';
import { CameraView, Camera } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from './Button';
import { scanAddress } from './address';
import { styles as s } from './tokens';

type Props = { open: (address: string) => void; close: () => void };

function denied() {
  Alert.alert('Allow camera access to scan the code.', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Open settings', onPress: () => void Linking.openSettings() },
  ]);
}

function useCamera(close: Props['close']) {
  const [ready, setReady] = useState(false);
  const cancel = useRef(close);
  useEffect(() => {
    let active = true;
    void Camera.requestCameraPermissionsAsync()
      .then(({ granted }) => {
        if (active && granted) {
          setReady(true);
        } else if (active) {
          cancel.current();
          denied();
        }
      })
      .catch(() => {
        if (active) {
          cancel.current();
          Alert.alert('The camera could not open.');
        }
      });
    return () => {
      active = false;
    };
  }, []);
  return ready;
}

function useScan({ open, close }: Props) {
  const busy = useRef(false);
  function scanned({ data }: { data: string }) {
    if (busy.current) {
      return;
    }
    busy.current = true;
    const address = scanAddress(data);
    if (address) {
      close();
      open(address);
    } else {
      Alert.alert('This code does not open an LMS.', undefined, [
        {
          text: 'Try again',
          onPress: () => {
            busy.current = false;
          },
        },
        { text: 'Cancel', style: 'cancel', onPress: close },
      ]);
    }
  }
  return scanned;
}

export function Scanner({ open, close }: Props) {
  const ready = useCamera(close);
  const scanned = useScan({ open, close });
  return (
    <Modal visible onRequestClose={close}>
      <SafeAreaView style={s.paper}>
        {ready && (
          <CameraView
            style={s.fill}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={scanned}
            onMountError={() => {
              close();
              Alert.alert('The camera could not open.');
            }}
          />
        )}
        <View style={s.footer}>
          <View style={s.end}>
            <Button label="Cancel" onPress={close} />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}
