/**
 * Approximate street address from the browser's position. Runs only from the technician's tap:
 * one `getCurrentPosition` and at most one OpenStreetMap Nominatim `reverse` request with
 * coordinates rounded to about 10 m. The coordinates are not returned, stored or sent anywhere else.
 */

export const NOMINATIM_REVERSE = 'https://nominatim.openstreetmap.org/reverse';
export const LOCATION_TIMEOUT_MS = 10_000;
export const LOOKUP_TIMEOUT_MS = 8_000;

/** Fictional address for demos, recordings and every case without a lookup result. */
export const DEMO_ADDRESS = '14 Sample Street, Sampleton';

export type LocatedAddress =
  | { status: 'found'; street: string }
  | { status: 'denied' | 'unavailable' | 'lookup_failed' };

export interface LocationDeps {
  geolocation?: Pick<Geolocation, 'getCurrentPosition'> | undefined;
  fetch?: typeof fetch;
}

function position(geo: Pick<Geolocation, 'getCurrentPosition'>): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => geo.getCurrentPosition(resolve, reject, {
    enableHighAccuracy: false, timeout: LOCATION_TIMEOUT_MS, maximumAge: 60_000,
  }));
}

interface NominatimAddress {
  road?: string; pedestrian?: string; house_number?: string; postcode?: string;
  city?: string; town?: string; village?: string; hamlet?: string; suburb?: string;
}

/** Street, house number, postcode and place in one line; null when the answer has no street. */
export function addressFromNominatim(body: unknown): string | null {
  const a = (body as { address?: NominatimAddress } | null)?.address;
  const street = a && (a.road ?? a.pedestrian);
  if (!street) return null;
  const place = a.city ?? a.town ?? a.village ?? a.hamlet ?? a.suburb;
  const first = [street, a.house_number].filter(Boolean).join(' ');
  const second = [a.postcode, place].filter(Boolean).join(' ');
  return [first, second].filter(Boolean).join(', ');
}

export async function locateAddress({
  geolocation = typeof navigator === 'undefined' ? undefined : navigator.geolocation,
  fetch: get = globalThis.fetch,
}: LocationDeps = {}): Promise<LocatedAddress> {
  if (!geolocation) return { status: 'unavailable' };
  let coords: GeolocationCoordinates;
  try {
    coords = (await position(geolocation)).coords;
  } catch (e) {
    return { status: (e as GeolocationPositionError)?.code === 1 ? 'denied' : 'unavailable' };
  }
  const url = new URL(NOMINATIM_REVERSE);
  url.search = new URLSearchParams({
    format: 'jsonv2', lat: coords.latitude.toFixed(4), lon: coords.longitude.toFixed(4),
    zoom: '18', addressdetails: '1', 'accept-language': 'en',
  }).toString();
  try {
    const response = await get(url, { credentials: 'omit', referrerPolicy: 'strict-origin', signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS) });
    if (!response.ok) return { status: 'lookup_failed' };
    const street = addressFromNominatim(await response.json());
    return street ? { status: 'found', street } : { status: 'lookup_failed' };
  } catch {
    return { status: 'lookup_failed' };
  }
}
