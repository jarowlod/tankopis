import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'pl.tankopis.app',
  appName: 'Tankopis',
  webDir: 'dist/tankopis/browser',
  plugins: {
    CapacitorSQLite: { androidIsEncryption: false },
  },
};

export default config;
