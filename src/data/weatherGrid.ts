/**
 * Fixed shared query shape: 48 locations, one model, seven days. Southern rows
 * span Ireland as well as Britain; northern offshore rows retain their spacing.
 * These are broad forecast samples, not individual shower-cell boundaries.
 */
export const WEATHER_GRID_LATITUDES = [51.5, 53.3, 55.0, 56.4, 57.6, 58.8, 60.0, 61.3] as const;
const SOUTHERN_LONGITUDES = [-10.5, -8.0, -5.4, -2.8, -0.2, 2.4];
const NORTHERN_LONGITUDES = [-6.0, -4.2, -2.5, -1.0, 0.6, 2.4];

export const WEATHER_GRID_POINTS = WEATHER_GRID_LATITUDES.flatMap(lat =>
  (lat <= 55 ? SOUTHERN_LONGITUDES : NORTHERN_LONGITUDES).map(lon => ({ lat, lon }))
);

// Rendering support extends beyond the outer samples; it does not add forecast points.
export const WEATHER_MAP_BOUNDS = { south: 49.5, north: 63, west: -12, east: 6.5 } as const;
export const WEATHER_FLOW_BOUNDS = { south: 50, north: 62.5, west: -12, east: 5.5 } as const;
