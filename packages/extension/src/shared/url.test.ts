import { describe, expect, it } from 'vitest';
import { DEFAULT_BRIDGE_URL } from './types';
import { isLoopbackBridgeUrl, normalizeServerUrl } from './url';

describe('extension bridge URL helpers', () => {
  it('supports localhost HTTP and remote HTTPS bridge URLs while rejecting cleartext remote HTTP and unsafe schemes', () => {
    expect(normalizeServerUrl('http://127.0.0.1:47832/')).toBe('http://127.0.0.1:47832');
    expect(normalizeServerUrl('http://localhost:47832/')).toBe('http://localhost:47832');
    expect(normalizeServerUrl('https://bridge.example.ts.net:8448/')).toBe('https://bridge.example.ts.net:8448');
    expect(normalizeServerUrl('https://bridge.example.com/pin-bridge/')).toBe(
      'https://bridge.example.com/pin-bridge',
    );
    expect(normalizeServerUrl('http://bridge.example:47832')).toBe(DEFAULT_BRIDGE_URL);
    expect(normalizeServerUrl('')).toBe(DEFAULT_BRIDGE_URL);
    expect(normalizeServerUrl('javascript:alert(1)')).toBe(DEFAULT_BRIDGE_URL);
    expect(normalizeServerUrl('file:///etc/passwd')).toBe(DEFAULT_BRIDGE_URL);
  });

  it('restricts auto-pairing strictly to http loopback origins', () => {
    expect(isLoopbackBridgeUrl('http://127.0.0.1:47832')).toBe(true);
    expect(isLoopbackBridgeUrl('http://localhost:47832')).toBe(true);
    expect(isLoopbackBridgeUrl('http://[::1]:47832')).toBe(true);
    expect(isLoopbackBridgeUrl('https://bridge.example.ts.net:8448')).toBe(false);
    expect(isLoopbackBridgeUrl('http://evil.example:47832')).toBe(false);
    expect(isLoopbackBridgeUrl('not-a-url')).toBe(false);
  });
});
