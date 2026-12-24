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
 * GET /api/v1/map/objects/
 */
export async function getMapObjects({ bounds, filters = {}, signal } = {}) {
  const params = {
    ...toBboxParams(bounds),
    ...filters,
  };

  const data = await apiRequest(`${BASE_PATH}/`, { params, signal });
  const list = extractList(data);

  if (!list) {
    throw new Error('Некорректный формат списка объектов карты');
  }

  return list.map(normalizeMapObject).filter(Boolean);
}

/**
 * GET /api/v1/map/objects/{object_id}/preview/
 */
export async function getMapObjectPreview(objectId, { signal } = {}) {
  const key = String(objectId);
  const data = await apiRequest(`${BASE_PATH}/${encodeURIComponent(key)}/preview/`, { signal });
  return normalizeMapObjectPreview(data);
}

/**
 * GET /api/v1/map/objects/{object_id}/
 */
export async function getMapObjectInfo(objectId, { signal } = {}) {
  const key = String(objectId);
  const data = await apiRequest(`${BASE_PATH}/${encodeURIComponent(key)}/`, { signal });
  return normalizeMapObjectInfo(data);
}

/**
 * GET /api/v1/map/objects/{object_id}/comments/
 */
export async function getMapObjectComments(objectId, { params, signal } = {}) {
  const data = await apiRequest(`${BASE_PATH}/${encodeURIComponent(objectId)}/comments/`, {
    params,
    signal,
  });
  return (extractList(data) || []).map(normalizeComment).filter(Boolean);
}

/**
 * GET /api/v1/map/objects/{object_id}/events/
 */
export async function getMapObjectEvents(objectId, { params, signal } = {}) {
  const data = await apiRequest(`${BASE_PATH}/${encodeURIComponent(objectId)}/events/`, {
    params,
    signal,
  });
  return (extractList(data) || []).map(normalizeObjectEvent).filter(Boolean);
}

/**
 * Параллельная загрузка полной карточки объекта карты (инфо + комментарии + события)
 */
export async function getMapObjectBundle(objectId, { signal } = {}) {
  const [infoRes, commentsRes, eventsRes] = await Promise.allSettled([
    getMapObjectInfo(objectId, { signal }),
    getMapObjectComments(objectId, { signal }),
    getMapObjectEvents(objectId, { signal }),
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