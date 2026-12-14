// Approximate centres of the seeded Chennai wards, for maps and "nearest ward" guesses.
export const WARD_CENTRES: Record<string, [number, number]> = {
  'Anna Nagar': [13.085, 80.2101],
  'T Nagar': [13.0418, 80.2341],
  'Velachery': [12.9815, 80.218],
  'Adyar': [13.0012, 80.2565],
  'Guindy': [13.0067, 80.2206],
};

export const CHENNAI: [number, number] = [13.0475, 80.2337];

// Older reports were saved with this placeholder instead of a real location.
export const PLACEHOLDER_POINT: [number, number] = [13.0827, 80.2707];

/** Name of the ward whose centre is closest to the point, if any is within ~6 km. */
export function nearestWardName(lat: number, lng: number): string | null {
  let best: string | null = null;
  let bestKm = Infinity;
  for (const [name, [wl, wg]] of Object.entries(WARD_CENTRES)) {
    const dLat = (lat - wl) * 111;
    const dLng = (lng - wg) * 111 * Math.cos((lat * Math.PI) / 180);
    const km = Math.hypot(dLat, dLng);
    if (km < bestKm) {
      bestKm = km;
      best = name;
    }
  }
  return bestKm <= 6 ? best : null;
}
