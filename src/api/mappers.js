export function extractList(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return null;

  const candidates = [
    data.items,
    data.objects,
    data.events,
    data.comments,
    data.results,
    data.data,
  ];

  return candidates.find(Array.isArray) ?? null;
}

function toNumber(value) {
  if (value === null || value === undefined || value === '') return NaN;
  return Number(value);
}

export function normalizeMapObject(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const lng = toNumber(raw.lng ?? raw.longitude ?? raw.lon ?? raw.location?.lng);
  const lat = toNumber(raw.lat ?? raw.latitude ?? raw.location?.lat);

  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;

  return {
    id: raw.id ?? raw.object_id ?? raw.title,
    title: raw.title ?? raw.name ?? 'Без названия',
    description: raw.description ?? raw.short_description ?? '',
    lng,
    lat,
    category: raw.category ?? null,
    color: raw.color || '#5B4DFF',
    imageUrl: raw.image_url ?? raw.imageUrl ?? raw.preview_image ?? null,
    visible: raw.visible !== false,
    raw,
  };
}

export function normalizeMapObjectPreview(raw) {
  if (!raw || typeof raw !== 'object') return null;

  return {
    id: raw.id ?? raw.object_id ?? null,
    title: raw.title ?? raw.name ?? '',
    description: raw.description ?? raw.short_description ?? '',
    address: raw.address ?? '',
    category: raw.category ?? null,
    rating: raw.rating ?? null,
    imageUrl: raw.image_url ?? raw.imageUrl ?? raw.preview_image ?? null,
    raw,
  };
}

export function normalizeMapObjectInfo(raw) {
  if (!raw || typeof raw !== 'object') return null;

  return {
    ...normalizeMapObjectPreview(raw),
    fullDescription: raw.full_description ?? raw.description ?? '',
    workingHours: raw.working_hours ?? raw.schedule ?? null,
    contacts: raw.contacts ?? null,
    photos: Array.isArray(raw.photos) ? raw.photos : [],
    raw,
  };
}

export function normalizeComment(raw, index) {
  if (!raw || typeof raw !== 'object') return null;

  return {
    id: raw.id ?? `comment-${index}`,
    author: raw.author ?? raw.username ?? raw.user_name ?? 'Гость',
    text: raw.text ?? raw.content ?? raw.body ?? '',
    rating: raw.rating ?? null,
    createdAt: raw.created_at ?? raw.createdAt ?? null,
    raw,
  };
}

export function normalizeObjectEvent(raw, index) {
  if (!raw || typeof raw !== 'object') return null;

  return {
    id: raw.id ?? `event-${index}`,
    title: raw.title ?? raw.name ?? 'Мероприятие',
    description: raw.description ?? '',
    date: raw.date ?? raw.start_date ?? null,
    time: raw.time ?? raw.start_time ?? '',
    place: raw.place ?? raw.place_name ?? '',
    location: raw.location ?? null,
    raw,
  };
}