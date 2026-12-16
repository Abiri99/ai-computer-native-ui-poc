import Constants from 'expo-constants';
import { Platform } from 'react-native';

const PORT = Number(process.env.EXPO_PUBLIC_UI_PORT ?? 8787);

/**
 * Where the app fetches the surface from.
 * 1. EXPO_PUBLIC_SURFACE_URL, if set.
 * 2. The same machine that serves the JS bundle (works for simulators, emulators and phones on Wi-Fi).
 * 3. Simulator / emulator defaults.
 */
export function surfaceUrl(): string {
  const explicit = process.env.EXPO_PUBLIC_SURFACE_URL;
  if (explicit) return explicit;
  const hostUri = Constants.expoConfig?.hostUri ?? '';
  let host = hostUri.split(':')[0];
  const isLoopback = !host || host === 'localhost' || host === '127.0.0.1';
  if (Platform.OS === 'android' && isLoopback) host = '10.0.2.2'; // the Mac, as seen from the Android emulator
  if (!host) host = 'localhost';
  return `http://${host}:${PORT}/surface`;
}

export const POLL_MS = Number(process.env.EXPO_PUBLIC_POLL_MS ?? 1000);

/** The surface server's base URL (agent, timeline and demo endpoints live next to /surface). */
export function serverBase(): string {
  return surfaceUrl().replace(/\/surface$/, '');
}
