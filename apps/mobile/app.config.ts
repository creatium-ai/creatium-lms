import type { ExpoConfig } from 'expo/config';
declare const process: { env: Record<string, string | undefined> };

const { APP_NAME, APP_ICON, APP_ID, APP_VERSION, APP_BUILD, GOOGLE_SERVICES_JSON } = process.env;
const firebase = GOOGLE_SERVICES_JSON?.trim();
const id = APP_ID || 'org.openlms.yourlms';

// The packages ask for these on their own. Nothing in the app uses them.
const unused = [
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.USE_BIOMETRIC',
  'android.permission.USE_FINGERPRINT',
  'android.permission.READ_APP_BADGE',
  'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
  'com.sec.android.provider.badge.permission.READ',
  'com.sec.android.provider.badge.permission.WRITE',
  'com.htc.launcher.permission.READ_SETTINGS',
  'com.htc.launcher.permission.UPDATE_SHORTCUT',
  'com.sonyericsson.home.permission.BROADCAST_BADGE',
  'com.sonymobile.home.permission.PROVIDER_INSERT_BADGE',
  'com.anddoes.launcher.permission.UPDATE_COUNT',
  'com.majeur.launcher.permission.UPDATE_BADGE',
  'com.huawei.android.launcher.permission.CHANGE_BADGE',
  'com.huawei.android.launcher.permission.READ_SETTINGS',
  'com.huawei.android.launcher.permission.WRITE_SETTINGS',
  'com.oppo.launcher.permission.READ_SETTINGS',
  'com.oppo.launcher.permission.WRITE_SETTINGS',
  'me.everything.badger.permission.BADGE_COUNT_READ',
  'me.everything.badger.permission.BADGE_COUNT_WRITE',
];
const forAlerts = [
  'android.permission.VIBRATE',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.WAKE_LOCK',
  'com.google.android.c2dm.permission.RECEIVE',
];

export default {
  name: APP_NAME || 'Your LMS',
  slug: 'your-lms',
  version: APP_VERSION || '0.1.0',
  icon: APP_ICON || './assets/icon.png',
  scheme: 'yourlms',
  updates: { enabled: false },
  ...(firebase && { extra: { alerts: true } }),
  ios: { bundleIdentifier: id, userInterfaceStyle: 'light' },
  android: {
    package: id,
    versionCode: Number(APP_BUILD || 1),
    ...(firebase && { googleServicesFile: firebase }),
    allowBackup: false,
    blockedPermissions: firebase ? unused : [...unused, ...forAlerts],
  },
  plugins: [
    ['./withWebView.cjs'],
    [
      'expo-camera',
      {
        cameraPermission: 'Use the camera to scan your LMS code and take part in lessons.',
        microphonePermission: 'Use the microphone to speak in lessons.',
      },
    ],
  ],
} satisfies ExpoConfig;
