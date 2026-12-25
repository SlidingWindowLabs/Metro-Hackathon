import type { RelayBrainConfig, RelayBrainWeights } from '@/lib/contracts';

/**
 * Centralized, configurable scoring weights for RelayBrain.
 * Values sum to 100 and represent maximum points per dimension.
 */
export const DEFAULT_RELAYBRAIN_WEIGHTS: RelayBrainWeights = {
  productRelevance: 25,
  geographicalProximity: 20,
  fulfilmentReliability: 20,
  responseSpeed: 15,
  inventoryFreshness: 15,
  verification: 5,
};

/**
 * Centralized default adaptive sourcing parameters.
 * Wave size matches create_offers RPC limit (max 5 per batch).
 */
export const DEFAULT_RELAYBRAIN_CONFIG: RelayBrainConfig = {
  initialRadiusKm: 10,
  expandedRadiusKm: 25,
  maxRadiusKm: 60,
  waveSize: 5,
  responseWaitMinutes: 20,
  maxStages: 4,
};

/**
 * Thresholds used by the deterministic scoring and performance engine.
 */
export const RELAYBRAIN_THRESHOLDS = {
  /** Minimum total offers before response speed score stops using neutral default. */
  minResponseSamples: 2,
  /** Minimum resolved transactions/checks before reliability stops using neutral default. */
  minReliabilitySamples: 2,
  /** Responses slower than this are treated as anomalous when trimming average. */
  responseOutlierMinutes: 24 * 60,
  /** Inventory confirmed within this many days is considered recent evidence. */
  recentInventoryDays: 14,
  /** Inventory confirmed within this many days is considered aging/stale evidence. */
  staleInventoryDays: 90,
  /** Urgency response-time targets (minutes) for full response speed points. */
  fastResponseMinutes: {
    now: 15,
    today: 30,
    this_week: 60,
  },
  /** Slow response ceiling (minutes) where speed score reaches minimum non-zero floor. */
  slowResponseMinutes: {
    now: 120,
    today: 240,
    this_week: 480,
  },
} as const;

/**
 * Approximate area centroids (lat, lng) for Pune MIDC industrial clusters.
 * Used strictly as fallback when exact supplier/buyer lat/lng coordinates are absent.
 */
export const AREA_CENTROIDS: Readonly<
  Record<string, { lat: number; lng: number }>
> = {
  bhosari: { lat: 18.6279, lng: 73.8475 },
  'bhosari midc': { lat: 18.6279, lng: 73.8475 },
  pimpri: { lat: 18.6298, lng: 73.7997 },
  'pimpri-chinchwad': { lat: 18.6298, lng: 73.7997 },
  chinchwad: { lat: 18.6285, lng: 73.7868 },
  chakan: { lat: 18.7606, lng: 73.8636 },
  'chakan midc': { lat: 18.7606, lng: 73.8636 },
  talawade: { lat: 18.6989, lng: 73.7916 },
  moshi: { lat: 18.6788, lng: 73.8466 },
  'alandi phata': { lat: 18.6769, lng: 73.9228 },
  alandi: { lat: 18.6769, lng: 73.8989 },
  hinjewadi: { lat: 18.5912, lng: 73.7389 },
  wakad: { lat: 18.5987, lng: 73.7688 },
  hadapsar: { lat: 18.5089, lng: 73.9259 },
  ranjangaon: { lat: 18.7544, lng: 74.2439 },
  pune: { lat: 18.5204, lng: 73.8567 },
};

export function resolveAreaCentroid(
  area: string | null | undefined,
): { lat: number; lng: number } | undefined {
  if (!area) return undefined;
  const key = area.trim().toLowerCase();
  if (AREA_CENTROIDS[key]) return AREA_CENTROIDS[key];
  for (const [label, coords] of Object.entries(AREA_CENTROIDS)) {
    if (key.includes(label) || label.includes(key)) {
      return coords;
    }
  }
  return undefined;
}
