import { apiRequest } from './client';
import {
  extractList,
  normalizeEventInfo,
  normalizeEventMapObject,
  normalizeEventMapPoint,
} from './mappers';

const BASE_PATH = '/api/v1/events';

function extractBounds(bounds) {
  if (!bounds) return null;

  const raw =
    typeof bounds.getWest === 'function'
      ? {
          west: Number(bounds.getWest().toFixed(6)),
          east: Number(bounds.getEast().toFixed(6)),
          south: Number(bounds.getSouth().toFixed(6)),
          north: Number(bounds.getNorth().toFixed(6)),
        }
      : {
          west: bounds.west,
          east: bounds.east,
          south: bounds.south,
          north: bounds.north,
        };

  const values = [raw.west, raw.east, raw.south, raw.north];
  const hasAny = values.some((v) => v !== undefined && v !== null);
  if (!hasAny) return null;

  const allValid = values.every((v) => typeof v === 'number' && Number.isFinite(v));
  if (!allValid) {
    throw new Error('Нужно передать все 4 границы (west, east, south, north) числами.');
  }
  if (raw.west >= raw.east) {
    throw new Error('Западная граница (west) должна быть меньше восточной (east).');
  }
  if (raw.south >= raw.north) {
    throw new Error('Южная граница (south) должна быть меньше северной (north).');
  }

  return raw;
}

function buildEventsListParams({
  bounds,
  zoom,
  dateFrom,
  dateTo,
  categoryIds,
  limit = 200,
  offset = 0,
} = {}) {
  const params = {};

  const validBounds = extractBounds(bounds);
  if (validBounds) {
    Object.assign(params, validBounds);
  }

  if (zoom !== undefined && zoom !== null) {
    params.zoom = Math.min(22, Math.max(0, Number(zoom)));
  }

  if (dateFrom) {
    params.date_from = dateFrom instanceof Date ? dateFrom.toISOString() : String(dateFrom);
  }
  if (dateTo) {
    params.date_to = dateTo instanceof Date ? dateTo.toISOString() : String(dateTo);
  }

  if (params.date_from && params.date_to && new Date(params.date_from) > new Date(params.date_to)) {
    throw new Error('dateFrom не может быть позже dateTo.');
  }

  if (Array.isArray(categoryIds) && categoryIds.length > 0) {
    params.category_ids = categoryIds.map(String);
  }

  if (limit !== undefined && limit !== null) {
    params.limit = Math.min(500, Math.max(1, Math.trunc(Number(limit))));
  }

  if (offset !== undefined && offset !== null) {
    params.offset = Math.max(0, Math.trunc(Number(offset)));
  }

  return params;
}

/**
 * GET /api/v1/events/
 */
export async function getEvents({
  bounds,
  zoom,
  dateFrom,
  dateTo,
  categoryIds,
  limit = 200,
  offset = 0,
  signal,
} = {}) {
  const params = buildEventsListParams({
    bounds,
    zoom,
    dateFrom,
    dateTo,
    categoryIds,
    limit,
    offset,
  });

  const data = await apiRequest(`${BASE_PATH}/`, { params, signal });
  const list = extractList(data);

  if (!list) {
    throw new Error('Некорректный формат списка мероприятий');
  }

  return list.map(normalizeEventMapPoint).filter(Boolean);
}

/**
 * GET /api/v1/events/{event_id}/
 */
export async function getEventInfo(eventId, { signal } = {}) {
  const key = String(eventId);
  const data = await apiRequest(`${BASE_PATH}/${encodeURIComponent(key)}/`, { signal });
  return normalizeEventInfo(data);
}

/**
 * GET /api/v1/events/{event_id}/map-objects/
 */
export async function getEventMapObject(eventId, { signal } = {}) {
  const key = String(eventId);
  const data = await apiRequest(`${BASE_PATH}/${encodeURIComponent(key)}/map-objects/`, { signal });
  return data ? normalizeEventMapObject(data) : null;
}

/**
 * Параллельная загрузка деталей события и привязанной площадки
 */
export async function getEventBundle(eventId, { signal } = {}) {
  const [infoRes, mapObjectRes] = await Promise.allSettled([
    getEventInfo(eventId, { signal }),
    getEventMapObject(eventId, { signal }),
  ]);

  if (infoRes.status === 'rejected') {
    throw infoRes.reason;
  }

  return {
    info: infoRes.value,
    mapObject: mapObjectRes.status === 'fulfilled' ? mapObjectRes.value : null,
    partialErrors: {
      mapObject: mapObjectRes.status === 'rejected' ? mapObjectRes.reason : null,
    },
  };
}

/**
 * Загрузка списка мероприятий с деталями для вкладок «Афиша» и «Календарь»
 */
export async function getEventsWithDetails(options = {}) {
  const { signal, ...listOptions } = options;
  const points = await getEvents({ ...listOptions, signal });

  const settled = await Promise.allSettled(
    points.map(async (point) => {
      const info = await getEventInfo(point.id, { signal });
      return {
        ...point,
        ...info,
        lat: point.lat,
        lng: point.lng,
        hasCoords: point.hasCoords,
        categorySlug: point.categorySlug,
      };
    }),
  );

  return settled
    .filter((res) => res.status === 'fulfilled' && res.value)
    .map((res) => res.value);
}