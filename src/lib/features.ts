import type { PlayerFeature } from '../components/song';

const RANGE_ENDPOINT = 'https://4stash.roasttid.com/range';
const QUERY_ENDPOINT = 'https://4stash.roasttid.com/query-data';
const FETCH_ENDPOINT = 'https://4stash.roasttid.com/fetch';

function normalizeFeatureList(items: unknown, source: string): PlayerFeature[] {
  if (!Array.isArray(items)) {
    return [];
  }

  const valid: PlayerFeature[] = [];
  for (const item of items) {
    if (typeof item?.id !== 'string' || typeof item?.metadata?.name !== 'string') {
      console.warn(`${source} skipped invalid feature:`, item);
      continue;
    }

    const rawColors = item.metadata.shaderColors;
    const shaderColors = Array.isArray(rawColors)
      ? rawColors.filter((c: unknown): c is string => typeof c === 'string' && c.trim().length > 0)
      : undefined;

    valid.push({
      ...(item as PlayerFeature),
      metadata: {
        ...item.metadata,
        shaderColors,
      },
    });
  }

  return valid;
}

export async function listFeatures(signal?: AbortSignal): Promise<PlayerFeature[]> {
  const res = await fetch(RANGE_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cursor: '0',
      limit: 1000,
      includeMetadata: true,
      includeData: false,
      includeVectors: false,
    }),
    signal,
  });
  if (!res.ok) return [];
  const payload = await res.json();
  return normalizeFeatureList(payload?.result?.vectors, '/range');
}

export async function searchFeatures(query: string): Promise<PlayerFeature[]> {
  const res = await fetch(QUERY_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      data: query,
      topK: 50,
      includeMetadata: true,
      includeData: false,
      includeVectors: false,
    }),
  });
  if (!res.ok) return [];
  const payload = await res.json();
  return normalizeFeatureList(payload?.result, '/query-data');
}

export async function fetchFeature(id: string): Promise<PlayerFeature | null> {
  const res = await fetch(FETCH_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ids: [id],
      includeMetadata: true,
      includeData: true,
      includeVectors: false,
    }),
  });
  if (!res.ok) return null;
  const payload = await res.json();
  const [record] = normalizeFeatureList(payload?.result, '/fetch');
  return record ?? null;
}
