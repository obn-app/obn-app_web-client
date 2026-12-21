import { apiRequest } from './client';
import {
  extractList,
  normalizeComment,
  normalizeMapObject,
  normalizeMapObjectInfo,
  normalizeMapObjectPreview,
  normalizeObjectEvent,
} from './mappers';

const BASE_PATH = '/api/v1/map/objects';

export const GLOBAL_BBOX = {
  west: -180,
  east: 180,
  south: -90,
  north: 90,
};

// Простой кэш в памяти для деталей конкретных объектов
const cache = {
  preview: new Map(),
  info: new Map(),
  comments: new Map(),
  events: new Map(),
};

/**
 * Приводит объект MapLibre LngLatBounds или обычный { west, east, south, north } к query-параметрам
 */
export function toBboxParams(bounds) {
  if (!bounds) return GLOBAL_BBOX;

  if (typeof bounds.getWest === 'function') {
    return {
      west: Number(bounds.getWest().toFixed(6)),
      east: Number(bounds.getEast().toFixed(6)),
      south: Number(bounds.getSouth().toFixed(6)),
      north: Number(bounds.getNorth().toFixed(6)),
    };
  }

  return {
    west: bounds.west ?? GLOBAL_BBOX.west,
    east: bounds.east ?? GLOBAL_BBOX.east,
    south: bounds.south ?? GLOBAL_BBOX.south,
    north: bounds.north ?? GLOBAL_BBOX.north,
  };
}

/**
 * GET /api/v1/map/objects
 */
export async function getMapObjects({ bounds, filters = {}, signal } = {}) {
  const params = {
    ...toBboxParams(bounds),
    ...filters,
  };

  const data = await apiRequest(BASE_PATH, { params, signal });
  const list = extractList(data);

  if (!list) {
    throw new Error('Некорректный формат списка объектов карты');
  }

  return list.map(normalizeMapObject).filter(Boolean);
}

/**
 * Загружает превью объекта через GET /api/v1/map/objects/{object_id}
 * (в обход /preview, который падает с 500 при пустом short_description)
 */
export async function getMapObjectPreview(objectId, { signal, force = false } = {}) {
  const key = String(objectId);
  if (!force && cache.preview.has(key)) {
    return cache.preview.get(key);
  }

  const info = await getMapObjectInfo(key, { signal, force });
  if (info) {
    cache.preview.set(key, info);
  }
  return info;
}

/**
 * GET /api/v1/map/objects/{object_id}
 */
export async function getMapObjectInfo(objectId, { signal, force = false } = {}) {
  const key = String(objectId);
  if (!force && cache.info.has(key)) {
    return cache.info.get(key);
  }

  const data = await apiRequest(`${BASE_PATH}/${encodeURIComponent(key)}`, { signal });
  const info = normalizeMapObjectInfo(data);

  if (info) cache.info.set(key, info);
  return info;
}

/**
 * GET /api/v1/map/objects/{object_id}/comments
 */
export async function getMapObjectComments(objectId, { params, signal, force = false } = {}) {
  const key = `${objectId}:${JSON.stringify(params || {})}`;
  if (!force && cache.comments.has(key)) {
    return cache.comments.get(key);
  }

  const data = await apiRequest(`${BASE_PATH}/${encodeURIComponent(objectId)}/comments`, {
    params,
    signal,
  });

  const comments = (extractList(data) || []).map(normalizeComment).filter(Boolean);
  cache.comments.set(key, comments);
  return comments;
}

/**
 * GET /api/v1/map/objects/{object_id}/events
 */
export async function getMapObjectEvents(objectId, { params, signal, force = false } = {}) {
  const key = `${objectId}:${JSON.stringify(params || {})}`;
  if (!force && cache.events.has(key)) {
    return cache.events.get(key);
  }

  const data = await apiRequest(`${BASE_PATH}/${encodeURIComponent(objectId)}/events`, {
    params,
    signal,
  });

  const events = (extractList(data) || []).map(normalizeObjectEvent).filter(Boolean);
  cache.events.set(key, events);
  return events;
}

/**
 * Параллельная загрузка данных для полной панели объекта.
 * Использует allSettled, чтобы ошибка в комментариях/событиях не ломала основную карточку.
 */
export async function getMapObjectBundle(objectId, { signal, force = false } = {}) {
  const [infoRes, commentsRes, eventsRes] = await Promise.allSettled([
    getMapObjectInfo(objectId, { signal, force }),
    getMapObjectComments(objectId, { signal, force }),
    getMapObjectEvents(objectId, { signal, force }),
  ]);

  if (infoRes.status === 'rejected') {
    throw infoRes.reason;
  }

  return {
    info: infoRes.value,
    comments: commentsRes.status === 'fulfilled' ? commentsRes.value : [],
    events: eventsRes.status === 'fulfilled' ? eventsRes.value : [],
    partialErrors: {
      comments: commentsRes.status === 'rejected' ? commentsRes.reason : null,
      events: eventsRes.status === 'rejected' ? eventsRes.reason : null,
    },
  };
}

export function clearMapObjectsCache(objectId) {
  if (objectId === undefined) {
    Object.values(cache).forEach((store) => store.clear());
    return;
  }

  const key = String(objectId);
  cache.preview.delete(key);
  cache.info.delete(key);

  [cache.comments, cache.events].forEach((store) => {
    for (const k of store.keys()) {
      if (k.startsWith(`${key}:`)) store.delete(k);
    }
  });
}