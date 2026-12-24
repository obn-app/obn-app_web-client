function toNullableNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export function extractList(data) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    for (const key of ['items', 'results', 'data', 'objects', 'events', 'comments']) {
      if (Array.isArray(data[key])) return data[key];
    }
  }
  return null;
}

function normalizeCategories(list) {
  if (!Array.isArray(list)) return [];
  return [...list]
    .sort((a, b) => (a?.sort_order ?? 0) - (b?.sort_order ?? 0))
    .map((c) => {
      if (typeof c === 'string') {
        return { id: c, kind: null, slug: c, name: c, sortOrder: 0 };
      }
      return {
        id: String(c.id ?? c.slug ?? c.name),
        kind: c.kind ?? null,
        slug: c.slug ?? '',
        name: c.name ?? c.slug ?? '',
        sortOrder: c.sort_order ?? 0,
      };
    })
    .filter((c) => Boolean(c.name));
}

function normalizeImages(list) {
  if (!Array.isArray(list)) return [];
  return [...list]
    .sort((a, b) => (a?.sort_order ?? 0) - (b?.sort_order ?? 0))
    .map((img, idx) => {
      if (typeof img === 'string') {
        return { id: String(idx), storagePath: img, sortOrder: idx };
      }
      return {
        id: String(img.id ?? idx),
        storagePath: img.storage_path ?? img.url ?? img.image_url ?? '',
        sortOrder: img.sort_order ?? idx,
      };
    })
    .filter((img) => Boolean(img.storagePath));
}

/**
 * MapObjectsResponse -> лёгкая точка на карте { id, lat, lng }
 */
export function normalizeMapObject(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const lat = toNullableNumber(raw.lat ?? raw.latitude);
  const lng = toNullableNumber(raw.lon ?? raw.lng ?? raw.longitude);
  if (lat === null || lng === null) return null;

  return {
    id: raw.id !== undefined && raw.id !== null ? String(raw.id) : `${lng},${lat}`,
    lat,
    lng,
    name: raw.name ?? raw.title ?? '',
    title: raw.name ?? raw.title ?? '',
    shortDescription: raw.short_description ?? null,
    description: raw.description ?? null,
    address: raw.address ?? null,
    yandexMapsUrl: raw.yandex_maps_url ?? null,
    categories: normalizeCategories(raw.categories),
    images: normalizeImages(raw.images),
    raw,
  };
}

/**
 * MapObjectPreviewSchema -> краткое превью по клику на точку
 */
export function normalizeMapObjectPreview(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const categories = normalizeCategories(raw.categories);
  const images = normalizeImages(raw.images);

  return {
    id: raw.id !== undefined && raw.id !== null ? String(raw.id) : '',
    name: raw.name ?? raw.title ?? '',
    title: raw.name ?? raw.title ?? '',
    shortDescription: raw.short_description ?? raw.description ?? '',
    description: raw.short_description ?? raw.description ?? '',
    yandexMapsUrl: raw.yandex_maps_url ?? null,
    address: raw.address ?? null,
    rating: raw.rating ?? null,
    categories,
    images,
    imageUrl: images[0]?.storagePath ?? raw.image_url ?? null,
    raw,
  };
}

/**
 * MapObjectSchema -> полная карточка объекта карты
 */
export function normalizeMapObjectInfo(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const lat = toNullableNumber(raw.lat ?? raw.latitude);
  const lng = toNullableNumber(raw.lon ?? raw.lng ?? raw.longitude);
  const categories = normalizeCategories(raw.categories);
  const images = normalizeImages(raw.images);

  return {
    id: raw.id !== undefined && raw.id !== null ? String(raw.id) : '',
    name: raw.name ?? raw.title ?? '',
    title: raw.name ?? raw.title ?? '',
    shortDescription: raw.short_description ?? null,
    description: raw.description ?? '',
    historyNote: raw.history_note ?? null,
    address: raw.address ?? null,
    lat,
    lng,
    hasCoords: lat !== null && lng !== null,
    yandexMapsUrl: raw.yandex_maps_url ?? null,
    workingHours: raw.working_hours ?? null,
    rating: raw.rating ?? null,
    categories,
    images,
    imageUrl: images[0]?.storagePath ?? raw.image_url ?? null,
    raw,
  };
}

/**
 * Комментарий объекта карты
 */
export function normalizeComment(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;

  return {
    id: String(raw.id ?? index),
    author:
      raw.author_name ??
      raw.user_name ??
      raw.username ??
      raw.author?.name ??
      'Житель Обнинска',
    text: raw.text ?? raw.content ?? raw.body ?? raw.comment ?? '',
    rating: raw.rating ?? null,
    createdAt: raw.created_at ?? raw.createdAt ?? null,
    raw,
  };
}

/**
 * EventPlaceResponse -> событие, привязанное к объекту карты
 */
export function normalizeObjectEvent(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;

  return {
    id: String(raw.id),
    title: raw.title ?? raw.name ?? 'Мероприятие',
    shortDescription: raw.short_description ?? raw.description ?? null,
    categories: normalizeCategories(raw.categories),
    startsAt: raw.starts_at ?? null,
    raw,
  };
}

/**
 * EventMapPointResponse -> точка мероприятия для карты
 */
export function normalizeEventMapPoint(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;

  const lat = toNullableNumber(raw.lat);
  const lng = toNullableNumber(raw.lon ?? raw.lng);

  return {
    id: String(raw.id),
    lat,
    lng,
    hasCoords: lat !== null && lng !== null,
    categorySlug: raw.category_slug ?? null,
    raw,
  };
}

/**
 * EventResponse -> полная карточка мероприятия
 */
export function normalizeEventInfo(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;

  return {
    id: String(raw.id),
    title: raw.title ?? '',
    shortDescription: raw.short_description ?? null,
    description: raw.description ?? null,
    startsAt: raw.starts_at ?? null,
    endsAt: raw.ends_at ?? null,
    placeId: raw.place_id ? String(raw.place_id) : null,
    yandexMapsUrl: raw.yandex_maps_url ?? null,
    ticketsUrl: raw.tickets_url ?? null,
    organizerId: raw.organizer_id ? String(raw.organizer_id) : null,
    status: raw.status ?? null,
    createdBy: raw.created_by ? String(raw.created_by) : null,
    raw,
  };
}

/**
 * MapObjectSchema | None -> площадка, к которой привязано мероприятие
 */
export function normalizeEventMapObject(raw) {
  return normalizeMapObjectInfo(raw);
}