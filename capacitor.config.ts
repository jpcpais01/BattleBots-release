import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.battlebots.game',
  appName: 'BATTLEBOTS',
  webDir: 'dist',
  backgroundColor: '#07080c',
  android: {
    backgroundColor: '#07080c',
    allowMixedContent: false,
  },
  plugins: {
    StatusBar: { overlaysWebView: true, style: 'DARK', backgroundColor: '#00000000' },
    ScreenOrientation: {},
  },
};

export default config;
