import { DEFAULT_BRIDGE_URL } from './types';

export function normalizeServerUrl(url: string | undefined): string {
  const trimmed = (url || DEFAULT_BRIDGE_URL).trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_BRIDGE_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_BRIDGE_URL;
    }
    if (!parsed.hostname) {
      return DEFAULT_BRIDGE_URL;
    }
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol}//${parsed.host}${cleanPath}`;
  } catch {
    return DEFAULT_BRIDGE_URL;
  }
}

export function isLoopbackBridgeUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:') return false;
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]';
  } catch {
    return false;
  }
}
