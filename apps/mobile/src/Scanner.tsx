import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Modal, Text, View } from 'react-native';
import { CameraView, Camera } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { CloseButton } from './CloseButton';
import { scanAddress } from './address';
import { camera as c } from './camera-styles';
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

/** The words and the frame over the camera. */
function Aim() {
  return (
    <View style={c.over} pointerEvents="none">
      <Text accessibilityRole="header" style={[s.title, s.small, c.light]}>
        Scan the code
      </Text>
      <View style={c.frame}>
        <View style={c.frameTl} />
        <View style={c.frameTr} />
        <View style={c.frameBl} />
        <View style={c.frameBr} />
      </View>
      <Text style={[s.copy, c.light]}>
        Open your LMS on a computer, select Mobile app, and scan the code.
      </Text>
    </View>
  );
}

export function Scanner({ open, close }: Props) {
  const ready = useCamera(close);
  const scanned = useScan({ open, close });
  return (
    <Modal visible onRequestClose={close} statusBarTranslucent>
      <View style={c.night}>
        <StatusBar style="light" />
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
        <Aim />
        <CloseButton onPress={close} dark />
      </View>
    </Modal>
  );
}
