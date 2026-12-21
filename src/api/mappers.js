export function extractList(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return null;

  const candidates = [
    data.items,
    data.objects,
    data.places,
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

function unwrapItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return raw.data ?? raw.object ?? raw.place ?? raw.item ?? raw.properties ?? raw;
}

function pickTitle(item) {
  if (!item || typeof item !== 'object') return '';

  const candidates = [
    item.name,
    item.title,
    item.short_title,
    item.place_name,
    item.object_name,
    item.display_name,
    item.full_name,
    item.label,
    item.caption,
  ];

  const found = candidates.find((v) => {
    if (typeof v !== 'string') return false;
    const trimmed = v.trim();
    return trimmed.length > 0 && trimmed.toLowerCase() !== 'без названия';
  });

  return found ? found.trim() : '';
}

export function normalizeMapObject(raw) {
  const item = unwrapItem(raw);
  if (!item) return null;

  const lng = toNumber(
    item.lng ??
      item.longitude ??
      item.lon ??
      item.location?.lng ??
      item.location?.lon ??
      item.coordinates?.[0]
  );
  const lat = toNumber(
    item.lat ??
      item.latitude ??
      item.location?.lat ??
      item.coordinates?.[1]
  );

  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;

  return {
    id: item.id ?? item.object_id ?? item.uuid ?? item.title ?? item.name,
    // Оставляем пустую строку вместо 'Без названия', чтобы App.jsx подтянул название из /preview
    title: pickTitle(item),
    description: item.description ?? item.short_description ?? '',
    address: item.address ?? item.full_address ?? '',
    lng,
    lat,
    category: item.category ?? item.category_name ?? null,
    color: item.color || '#5B4DFF',
    imageUrl: item.image_url ?? item.imageUrl ?? item.preview_image ?? null,
    visible: item.visible !== false,
    raw: item,
  };
}

export function normalizeMapObjectPreview(raw) {
  const item = unwrapItem(raw);
  if (!item) return null;

  return {
    id: item.id ?? item.object_id ?? item.uuid ?? null,
    title: pickTitle(item),
    description: item.description ?? item.short_description ?? '',
    address: item.address ?? item.full_address ?? '',
    category: item.category ?? item.category_name ?? null,
    rating: item.rating ?? null,
    imageUrl: item.image_url ?? item.imageUrl ?? item.preview_image ?? null,
    raw: item,
  };
}

export function normalizeMapObjectInfo(raw) {
  const item = unwrapItem(raw);
  if (!item) return null;

  return {
    ...normalizeMapObjectPreview(item),
    fullDescription: item.full_description ?? item.description ?? '',
    workingHours: item.working_hours ?? item.schedule ?? null,
    contacts: item.contacts ?? null,
    photos: Array.isArray(item.photos) ? item.photos : [],
    raw: item,
  };
}

export function normalizeComment(raw, index) {
  const item = unwrapItem(raw);
  if (!item) return null;

  return {
    id: item.id ?? `comment-${index}`,
    author: item.author ?? item.username ?? item.user_name ?? 'Гость',
    text: item.text ?? item.content ?? item.body ?? '',
    rating: item.rating ?? null,
    createdAt: item.created_at ?? item.createdAt ?? null,
    raw: item,
  };
}

export function normalizeObjectEvent(raw, index) {
  const item = unwrapItem(raw);
  if (!item) return null;

  return {
    id: item.id ?? `event-${index}`,
    title: pickTitle(item) || 'Мероприятие',
    description: item.description ?? '',
    date: item.date ?? item.start_date ?? null,
    time: item.time ?? item.start_time ?? '',
    place: item.place ?? item.place_name ?? '',
    location: item.location ?? null,
    raw: item,
  };
}