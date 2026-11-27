type LatLng = { lat: number; lng: number };

/**
 * Resolve a street address to latitude/longitude using Google Geocoding API.
 * Returns null if the geocoding fails.
 */
export async function geocodeAddress(address: string): Promise<LatLng | null> {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!apiKey) return null;
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${apiKey}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.status !== 'OK' || !data.results?.[0]?.geometry?.location) return null;
    const { lat, lng } = data.results[0].geometry.location as LatLng;
    return { lat, lng };
  } catch (e) {
    console.error('Geocoding error:', e);
    return null;
  }
}


/**
 * Resolve a street address to latitude/longitude using Google Geocoding API.
 * Returns null if the geocoding fails.
 */
export async function geocodeAddress(address: string): Promise<LatLngLiteral | null> {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!apiKey) return null;
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${apiKey}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.status !== 'OK' || !data.results?.[0]?.geometry?.location) return null;
    const { lat, lng } = data.results[0].geometry.location as LatLngLiteral;
    return { lat, lng };
  } catch (e) {
    console.error('Geocoding error:', e);
    return null;
  }
}
