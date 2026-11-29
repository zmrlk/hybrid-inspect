import { describe, expect, it, vi } from 'vitest';
import { addressFromNominatim, locateAddress, NOMINATIM_REVERSE } from '../../../../../src/screens/tech/customers/location';

const at = (latitude: number, longitude: number) => ({
  getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude, longitude } } as GeolocationPosition),
});
const refuse = (code: number) => ({ getCurrentPosition: (_: PositionCallback, fail?: PositionErrorCallback | null) => fail?.({ code } as GeolocationPositionError) });
const reply = (body: unknown, ok = true) => vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({ ok, json: async () => body }) as Response);

describe('approximate address from location', () => {
  it('sends one rounded reverse lookup to Nominatim and returns street, number and place', async () => {
    const fetch = reply({ address: { road: 'Sample Street', house_number: '14', postcode: '00-001', city: 'Sampleton' } });
    expect(await locateAddress({ geolocation: at(50.0812345, 19.8912345), fetch })).toEqual({ status: 'found', street: 'Sample Street 14, 00-001 Sampleton' });
    expect(fetch).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetch.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe(NOMINATIM_REVERSE);
    expect([url.searchParams.get('lat'), url.searchParams.get('lon')]).toEqual(['50.0812', '19.8912']);
  });

  it('makes no request when location is denied or unavailable', async () => {
    const fetch = reply({});
    expect(await locateAddress({ geolocation: refuse(1), fetch })).toEqual({ status: 'denied' });
    expect(await locateAddress({ geolocation: refuse(3), fetch })).toEqual({ status: 'unavailable' });
    expect(await locateAddress({ geolocation: undefined, fetch })).toEqual({ status: 'unavailable' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports a failed lookup for HTTP errors, network errors and answers without a street', async () => {
    expect(await locateAddress({ geolocation: at(1, 2), fetch: reply({}, false) })).toEqual({ status: 'lookup_failed' });
    expect(await locateAddress({ geolocation: at(1, 2), fetch: vi.fn(async () => { throw new TypeError('offline'); }) })).toEqual({ status: 'lookup_failed' });
    expect(await locateAddress({ geolocation: at(1, 2), fetch: reply({ address: { city: 'Sampleton' } }) })).toEqual({ status: 'lookup_failed' });
    expect(addressFromNominatim(null)).toBeNull();
    expect(addressFromNominatim({ address: { pedestrian: 'Market Square', village: 'Sampleby' } })).toBe('Market Square, Sampleby');
  });
});
