const DEFAULT_STALE_TIME = 30_000;

const cache = new Map();
const inFlightRequests = new Map();
const cacheVersions = new Map();

function buildCacheKey(token, resourceKey) {
  if (!token || !resourceKey) return null;
  return String(token) + "::" + String(resourceKey);
}

export function getSessionCache(token, resourceKey, staleTime = DEFAULT_STALE_TIME) {
  const key = buildCacheKey(token, resourceKey);
  if (!key) return null;

  const entry = cache.get(key);
  if (!entry) return null;

  return {
    data: entry.data,
    updatedAt: entry.updatedAt,
    isFresh: Date.now() - entry.updatedAt < staleTime,
  };
}

export async function fetchSessionCache(
  token,
  resourceKey,
  fetcher,
  { force = false, staleTime = DEFAULT_STALE_TIME } = {},
) {
  const key = buildCacheKey(token, resourceKey);
  if (!key) {
    throw new Error("A signed-in session and cache resource key are required.");
  }

  const cached = cache.get(key);
  if (!force && cached && Date.now() - cached.updatedAt < staleTime) {
    return cached.data;
  }

  const existingRequest = inFlightRequests.get(key);
  if (existingRequest) return existingRequest;

  const version = cacheVersions.get(key) || 0;
  const request = Promise.resolve()
    .then(fetcher)
    .then((data) => {
      // An invalidated request must not repopulate an outdated cache entry.
      if ((cacheVersions.get(key) || 0) !== version) {
        const replacementRequest = inFlightRequests.get(key);
        if (replacementRequest && replacementRequest !== request) {
          return replacementRequest;
        }

        return cache.get(key)?.data ?? data;
      }

      cache.set(key, { data, updatedAt: Date.now() });
      return data;
    })
    .finally(() => {
      if (inFlightRequests.get(key) === request) {
        inFlightRequests.delete(key);
      }
    });

  inFlightRequests.set(key, request);
  return request;
}

export function setSessionCache(token, resourceKey, data) {
  const key = buildCacheKey(token, resourceKey);
  if (!key) return;

  cacheVersions.set(key, (cacheVersions.get(key) || 0) + 1);
  inFlightRequests.delete(key);
  cache.set(key, { data, updatedAt: Date.now() });
}

export function invalidateSessionCache(token, resourceKeys = []) {
  if (!token) return;
  const keys = Array.isArray(resourceKeys) ? resourceKeys : [resourceKeys];

  if (keys.length === 0) {
    clearSessionCache(token);
    return;
  }

  keys.forEach((resourceKey) => {
    const key = buildCacheKey(token, resourceKey);
    if (!key) return;
    cacheVersions.set(key, (cacheVersions.get(key) || 0) + 1);
    cache.delete(key);
    inFlightRequests.delete(key);
  });
}

export function clearSessionCache(token) {
  if (!token) return;
  const prefix = String(token) + "::";
  const keys = new Set([
    ...cache.keys(),
    ...inFlightRequests.keys(),
    ...cacheVersions.keys(),
  ]);

  keys.forEach((key) => {
    if (!key.startsWith(prefix)) return;
    cacheVersions.set(key, (cacheVersions.get(key) || 0) + 1);
    cache.delete(key);
    inFlightRequests.delete(key);
  });
}
