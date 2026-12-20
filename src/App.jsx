import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import fallbackPlacesData from './places.json';
import eventsData from './events.json';
import obninskBorder from './obninsk_border.json';
import CalendarView from './components/CalendarView';
import { useFavorites } from './hooks/useFavorites';
import { formatDateRu } from './utils/dates';
import {
  getMapObjects,
  getMapObjectPreview,
  isAbortError,
} from './api';
import './App.css';

const maplibregl = window.maplibregl;

const OBNINSK_CENTER = [36.6010, 55.1040];

const CITY_FIT_BOUNDS = [
  [36.5371, 55.0518],
  [36.6652, 55.1566],
];

const OBNINSK_MAX_BOUNDS = [
  [36.3200, 55.0100],
  [36.8800, 55.1950],
];

const OUTER_BOX = [
  [35.0, 56.0],
  [38.0, 56.0],
  [38.0, 54.0],
  [35.0, 54.0],
  [35.0, 56.0],
];

const BELKINO_COORDS = [36.5878, 55.1215];
const BELKINO_HERO_IMAGE = `${import.meta.env.BASE_URL}belkino-hero.png`;

const CATEGORY_CHIPS = [
  { id: 'all', label: 'Все' },
  {
    id: 'sport',
    label: 'Спорт',
    keywords: ['sport', 'спорт', 'забег', 'скалодром', 'бассейн', 'стадион', 'фитнес', 'каток', 'олимп'],
  },
  {
    id: 'hobby',
    label: 'Хобби',
    keywords: ['hobby', 'хобби', 'мастер-класс', 'мастер', 'игры', 'квиз', 'студия', 'глина', 'творч', 'клуб'],
  },
  {
    id: 'kids',
    label: 'С детьми',
    keywords: ['kids', 'park', 'дет', 'праздник', 'ярмарка', 'семейн', 'парк', 'площадк', 'белкин'],
  },
  {
    id: 'culture',
    label: 'Культура',
    keywords: [
      'culture', 'museum', 'science', 'культур', 'история', 'лекция', 'выставка',
      'музей', 'театр', 'музыка', 'концерт', 'экскурсия', 'наук', 'аэс', 'дом учёных',
    ],
  },
  { id: 'favorites', label: 'Избранное' },
];

const ASSIGNABLE_CATEGORIES = ['sport', 'hobby', 'kids', 'culture'];

const CATEGORY_LABELS = {
  sport: 'Спорт',
  hobby: 'Хобби',
  kids: 'С детьми',
  culture: 'Культура',
};

const FEED_DATE_CHIPS = [
  { id: 'today', label: 'Сегодня' },
  { id: 'weekend', label: 'На выходных' },
  { id: 'calendar', label: 'Выбрать дату' },
];

const MOVE_DEBOUNCE_MS = 350;

function isPlaceholderTitle(value) {
  const text = String(value ?? '').trim().toLowerCase();
  return !text || text === 'без названия';
}

function getPlaceKey(place) {
  return String(place?.id ?? place?.title ?? place?.name ?? '');
}

function getRawPlaceTitle(place, preview = null) {
  const candidates = [
    preview?.title,
    preview?.name,
    preview?.object_name,
    preview?.raw?.title,
    preview?.raw?.name,
    place?.title,
    place?.name,
    place?.short_title,
    place?.object_name,
    place?.label,
    place?.raw?.title,
    place?.raw?.name,
    place?.raw?.short_title,
    place?.raw?.object_name,
  ];
  const found = candidates.find((v) => typeof v === 'string' && !isPlaceholderTitle(v));
  return found ? found.trim() : '';
}

function getPlaceCoords(place) {
  const lng = Number(place?.lng ?? place?.longitude ?? place?.lon);
  const lat = Number(place?.lat ?? place?.latitude);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return [lng, lat];
}

function getStableIndex(seed, fallbackIndex = 0) {
  const str = String(seed ?? '');
  if (!str) return fallbackIndex;
  const num = Number(str);
  if (Number.isFinite(num)) return Math.abs(Math.trunc(num));

  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function resolvePlaceCategory(place, preview, index) {
  const rawCategory = String(place?.category || preview?.category || '').toLowerCase().trim();
  if (CATEGORY_LABELS[rawCategory]) return rawCategory;

  const haystack = [
    rawCategory,
    getRawPlaceTitle(place, preview),
    place?.description,
    preview?.description,
    ...(Array.isArray(place?.tags) ? place.tags : []),
    ...(Array.isArray(place?.categories) ? place.categories : []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  for (const chip of CATEGORY_CHIPS) {
    if (!chip.keywords) continue;
    if (chip.keywords.some((kw) => haystack.includes(kw))) {
      return chip.id;
    }
  }

  const idx = getStableIndex(place?.id, index) % ASSIGNABLE_CATEGORIES.length;
  return ASSIGNABLE_CATEGORIES[idx];
}

function matchesEventCategory(ev, categoryId, isFavorite) {
  if (categoryId === 'all') return true;
  if (categoryId === 'favorites') return isFavorite(ev.id);

  const chip = CATEGORY_CHIPS.find((c) => c.id === categoryId);
  if (!chip?.keywords) return true;

  const haystack = [
    ev.title,
    ev.description,
    ev.place,
    ...(Array.isArray(ev.tags) ? ev.tags : []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return chip.keywords.some((kw) => haystack.includes(kw));
}

function matchesEventDateFilter(ev, dateFilter) {
  if (!dateFilter || !ev?.date) return true;
  const [y, m, d] = ev.date.split('-').map(Number);
  const evDate = new Date(y, m - 1, d);
  const now = new Date();

  if (dateFilter === 'today') {
    return (
      evDate.getFullYear() === now.getFullYear() &&
      evDate.getMonth() === now.getMonth() &&
      evDate.getDate() === now.getDate()
    );
  }
  if (dateFilter === 'weekend') {
    const dayOfWeek = evDate.getDay();
    return dayOfWeek === 0 || dayOfWeek === 6;
  }
  return true;
}

function formatAfishaDate(dateKey, time) {
  if (!dateKey) return time || '';
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(date);
  const weekdayCap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const month = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(date);
  const monthCap = month.charAt(0).toUpperCase() + month.slice(1);
  return `${weekdayCap}, ${d} ${monthCap}${time ? ` · ${time}` : ''}`;
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function getAdaptivePadding() {
  const w = window.innerWidth;
  if (w < 768) return { top: 24, bottom: 24, left: 24, right: 24 };
  if (w < 1024) return { top: 32, bottom: 32, left: 32, right: 32 };
  return { top: 40, bottom: 40, left: 40, right: 40 };
}

function AtomIllustration({ className = '' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 180 180"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <ellipse
        cx="90"
        cy="90"
        rx="74"
        ry="28"
        transform="rotate(-30 90 90)"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <ellipse
        cx="90"
        cy="90"
        rx="74"
        ry="28"
        transform="rotate(30 90 90)"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <ellipse
        cx="90"
        cy="90"
        rx="74"
        ry="28"
        transform="rotate(90 90 90)"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <circle cx="90" cy="90" r="14" fill="currentColor" />
      <circle cx="90" cy="90" r="4.5" fill="var(--atom-core, #22201E)" />
      <circle cx="34" cy="118" r="3.5" fill="currentColor" />
      <circle cx="151" cy="70" r="3.5" fill="currentColor" />
      <circle cx="90" cy="18" r="3.5" fill="currentColor" />
    </svg>
  );
}

export default function App() {
  const mapContainer = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef({});
  const objectsAbortRef = useRef(null);
  const previewAbortRef = useRef(null);
  const previewCacheRef = useRef(new Map());
  const previewInFlightRef = useRef(new Set());
  const usingFallbackRef = useRef(false);

  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [isLoadingPlaces, setIsLoadingPlaces] = useState(false);
  const [showDefaultMapIcons, setShowDefaultMapIcons] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const [view, setView] = useState('feed'); // 'feed' | 'map' | 'calendar'
  const [mapCategory, setMapCategory] = useState('all');
  const [feedCategory, setFeedCategory] = useState('all');
  const [feedDateFilter, setFeedDateFilter] = useState(null); // null | 'today' | 'weekend'

  const [places, setPlaces] = useState([]);
  const [previewsById, setPreviewsById] = useState({});
  const [selectedPlaceKey, setSelectedPlaceKey] = useState(null);
  const [customEventPlace, setCustomEventPlace] = useState(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');

  const { toggleFavorite, isFavorite } = useFavorites();

  // Обогащённые точки для карты
  const enrichedPlaces = useMemo(() => {
    const rawList = Array.isArray(places) ? places : [];
    return rawList
      .filter((p) => p && p.visible !== false)
      .map((place, index) => {
        const key = getPlaceKey(place);
        const preview =
          place.id !== undefined && place.id !== null ? previewsById[String(place.id)] : null;

        const title = getRawPlaceTitle(place, preview) || `Точка #${place.id ?? index + 1}`;
        const categoryId = resolvePlaceCategory(place, preview, index);
        const categoryLabel = CATEGORY_LABELS[categoryId] || 'Место';

        const extraTags = [
          ...(Array.isArray(place.tags) ? place.tags : []),
          ...(Array.isArray(place.categories) ? place.categories : []),
        ].filter((t) => t && t.toLowerCase() !== categoryLabel.toLowerCase());

        return {
          ...place,
          _key: key,
          _title: title,
          _categoryId: categoryId,
          _categoryLabel: categoryLabel,
          _tags: [categoryLabel, ...extraTags].slice(0, 2),
          _preview: preview,
        };
      });
  }, [places, previewsById]);

  // Отфильтрованные точки карты
  const visibleMapPlaces = useMemo(() => {
    if (mapCategory === 'all') return enrichedPlaces;
    if (mapCategory === 'favorites') {
      return enrichedPlaces.filter((p) => isFavorite(p._key));
    }
    return enrichedPlaces.filter((p) => p._categoryId === mapCategory);
  }, [enrichedPlaces, mapCategory, isFavorite]);

  // Отфильтрованные мероприятия для экрана «Лента / Афиша»
  const visibleFeedEvents = useMemo(() => {
    return (Array.isArray(eventsData) ? eventsData : [])
      .filter((ev) => matchesEventDateFilter(ev, feedDateFilter))
      .filter((ev) => matchesEventCategory(ev, feedCategory, isFavorite));
  }, [feedDateFilter, feedCategory, isFavorite]);

  const selectedPlace = useMemo(() => {
    if (customEventPlace) return customEventPlace;
    if (!selectedPlaceKey) return visibleMapPlaces[0] || null;
    return (
      visibleMapPlaces.find((p) => p._key === selectedPlaceKey) ||
      enrichedPlaces.find((p) => p._key === selectedPlaceKey) ||
      visibleMapPlaces[0] ||
      null
    );
  }, [customEventPlace, selectedPlaceKey, visibleMapPlaces, enrichedPlaces]);

  const fetchPlacePreview = useCallback(async (place) => {
    if (!place || usingFallbackRef.current || place.id === undefined || place.id === null) {
      setIsLoadingPreview(false);
      return;
    }

    const idKey = String(place.id);
    if (previewCacheRef.current.has(idKey)) {
      setIsLoadingPreview(false);
      return;
    }

    previewAbortRef.current?.abort();
    const controller = new AbortController();
    previewAbortRef.current = controller;

    setIsLoadingPreview(true);
    try {
      const preview = await getMapObjectPreview(place.id, {
        signal: controller.signal,
      });
      if (controller.signal.aborted || !preview) return;
      previewCacheRef.current.set(idKey, preview);
      setPreviewsById((prev) => ({ ...prev, [idKey]: preview }));
    } catch (err) {
      if (isAbortError(err)) return;
      console.error(`Не удалось загрузить превью объекта ${place.id}:`, err);
    } finally {
      if (!controller.signal.aborted) {
        setIsLoadingPreview(false);
      }
    }
  }, []);

  // Автодогрузка названий из /preview, если /objects не отдал title
  useEffect(() => {
    if (usingFallbackRef.current || !Array.isArray(places) || places.length === 0) return;

    const missingTitlePlaces = places.filter((p) => {
      if (p?.id === undefined || p?.id === null) return false;
      const idKey = String(p.id);
      if (previewCacheRef.current.has(idKey) || previewInFlightRef.current.has(idKey)) {
        return false;
      }
      return !getRawPlaceTitle(p);
    });

    if (missingTitlePlaces.length === 0) return;

    const controller = new AbortController();

    missingTitlePlaces.forEach((place) => {
      const idKey = String(place.id);
      previewInFlightRef.current.add(idKey);

      getMapObjectPreview(place.id, { signal: controller.signal })
        .then((preview) => {
          if (controller.signal.aborted || !preview) return;
          previewCacheRef.current.set(idKey, preview);
          setPreviewsById((prev) => ({ ...prev, [idKey]: preview }));
        })
        .catch((err) => {
          if (!isAbortError(err)) {
            console.error(`Не удалось подгрузить название объекта ${place.id}:`, err);
          }
        })
        .finally(() => {
          previewInFlightRef.current.delete(idKey);
        });
    });

    return () => controller.abort();
  }, [places]);

  const selectPlace = useCallback(
    (place, { fly = false, switchToMap = false } = {}) => {
      if (!place) return;
      if (switchToMap) setView('map');

      setCustomEventPlace(null);
      setSelectedPlaceKey(place._key || getPlaceKey(place));
      fetchPlacePreview(place);

      if (fly && mapRef.current) {
        const coords = getPlaceCoords(place);
        if (coords) {
          mapRef.current.flyTo({
            center: coords,
            zoom: Math.max(mapRef.current.getZoom(), 14.2),
            duration: 750,
          });
        }
      }
    },
    [fetchPlacePreview]
  );

  useEffect(() => {
    setCustomEventPlace(null);
    if (visibleMapPlaces.length === 0) {
      setSelectedPlaceKey(null);
      return;
    }
    const stillVisible = visibleMapPlaces.some((p) => p._key === selectedPlaceKey);
    if (!stillVisible) {
      setSelectedPlaceKey(visibleMapPlaces[0]._key);
      fetchPlacePreview(visibleMapPlaces[0]);
    }
  }, [mapCategory, visibleMapPlaces, selectedPlaceKey, fetchPlacePreview]);

  // 1. Инициализация карты MapLibre
  useEffect(() => {
    if (!mapContainer.current || !maplibregl) return;

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: OBNINSK_CENTER,
      bounds: CITY_FIT_BOUNDS,
      fitBoundsOptions: { padding: getAdaptivePadding() },
      minZoom: 10,
      maxZoom: 18,
      maxBounds: OBNINSK_MAX_BOUNDS,
      attributionControl: false,
    });

    mapRef.current = map;

    let moveDebounceTimer = null;

    const loadObjects = async (bounds) => {
      objectsAbortRef.current?.abort();
      const controller = new AbortController();
      objectsAbortRef.current = controller;

      setIsLoadingPlaces(true);
      try {
        const list = await getMapObjects({
          bounds,
          filters: { limit: 10 },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        usingFallbackRef.current = false;
        setPlaces(Array.isArray(list) ? list : []);
      } catch (err) {
        if (isAbortError(err)) return;
        console.error('Не удалось загрузить объекты с бэкенда, используем локальный JSON:', err);
        usingFallbackRef.current = true;
        setPlaces(fallbackPlacesData);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingPlaces(false);
        }
      }
    };

    const handleMapMoveEnd = () => {
      clearTimeout(moveDebounceTimer);
      moveDebounceTimer = setTimeout(() => {
        loadObjects(map.getBounds());
      }, MOVE_DEBOUNCE_MS);
    };

    map.on('load', () => {
      map.resize();
      map.fitBounds(CITY_FIT_BOUNDS, {
        padding: getAdaptivePadding(),
        duration: 0,
      });

      const layers = map.getStyle().layers || [];
      layers.forEach((layer) => {
        const id = layer.id.toLowerCase();

        if (id.includes('poi')) {
          map.setLayoutProperty(
            layer.id,
            'visibility',
            showDefaultMapIcons ? 'visible' : 'none'
          );
          return;
        }

        if (
          id.includes('boundary') ||
          id.includes('admin') ||
          layer['source-layer'] === 'boundary'
        ) {
          map.setLayoutProperty(layer.id, 'visibility', 'none');
          return;
        }

        try {
          if (layer.type === 'background') {
            map.setPaintProperty(layer.id, 'background-color', '#EFECE4');
          } else if (layer.type === 'fill') {
            if (id.includes('water')) {
              map.setPaintProperty(layer.id, 'fill-color', '#C5D6E3');
            } else if (
              id.includes('park') ||
              id.includes('wood') ||
              id.includes('forest') ||
              id.includes('grass') ||
              id.includes('landcover')
            ) {
              map.setPaintProperty(layer.id, 'fill-color', '#D7E2CE');
            } else if (id.includes('building')) {
              map.setPaintProperty(layer.id, 'fill-color', '#DDD9CE');
            }
          } else if (layer.type === 'line') {
            if (id.includes('water')) {
              map.setPaintProperty(layer.id, 'line-color', '#C5D6E3');
            } else if (
              (id.includes('road') || id.includes('highway') || id.includes('street')) &&
              !id.includes('casing')
            ) {
              map.setPaintProperty(layer.id, 'line-color', '#FFFFFF');
            }
          }
        } catch {
          // Игнорируем слои с expression-свойствами
        }
      });

      map.addSource('obninsk-mask-source', {
        type: 'geojson',
        data: {
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [OUTER_BOX, obninskBorder],
          },
        },
      });

      map.addSource('obninsk-city-source', {
        type: 'geojson',
        data: {
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [obninskBorder],
          },
        },
      });

      map.addLayer({
        id: 'obninsk-mask-layer',
        type: 'fill',
        source: 'obninsk-mask-source',
        paint: {
          'fill-color': '#E6E0D5',
          'fill-opacity': 0.58,
        },
      });

      map.addLayer({
        id: 'obninsk-city-fill',
        type: 'fill',
        source: 'obninsk-city-source',
        paint: {
          'fill-color': '#0068AC',
          'fill-opacity': 0.03,
        },
      });

      map.addLayer({
        id: 'obninsk-border-glow',
        type: 'line',
        source: 'obninsk-city-source',
        paint: {
          'line-color': '#0068AC',
          'line-width': 6,
          'line-opacity': 0.14,
          'line-blur': 3,
        },
      });

      map.addLayer({
        id: 'obninsk-border-line',
        type: 'line',
        source: 'obninsk-city-source',
        paint: {
          'line-color': '#0068AC',
          'line-width': 1.8,
          'line-opacity': 0.75,
        },
      });

      setIsMapLoaded(true);
      loadObjects(map.getBounds());
      map.on('moveend', handleMapMoveEnd);
    });

    const resizeObserver = new ResizeObserver(() => {
      if (mapRef.current) mapRef.current.resize();
    });
    resizeObserver.observe(mapContainer.current);

    return () => {
      resizeObserver.disconnect();
      clearTimeout(moveDebounceTimer);
      map.off('moveend', handleMapMoveEnd);
      objectsAbortRef.current?.abort();
      previewAbortRef.current?.abort();
      Object.values(markersRef.current).forEach(({ marker }) => marker.remove());
      markersRef.current = {};
      map.remove();
      mapRef.current = null;
      setIsMapLoaded(false);
    };
  }, []);

  useEffect(() => {
    if (view === 'map' && mapRef.current) {
      requestAnimationFrame(() => {
        mapRef.current?.resize();
      });
    }
  }, [view]);

  // 2. Синхронизация неплавающих маркеров
  useEffect(() => {
    const map = mapRef.current;
    if (!isMapLoaded || !map) return;

    const validPlaces = visibleMapPlaces.filter((place) => Boolean(getPlaceCoords(place)));
    const nextKeys = new Set(validPlaces.map((p) => p._key));

    Object.entries(markersRef.current).forEach(([key, entry]) => {
      if (!nextKeys.has(key)) {
        entry.marker.remove();
        delete markersRef.current[key];
      }
    });

    validPlaces.forEach((place) => {
      const key = place._key;
      const existing = markersRef.current[key];

      if (existing) {
        existing.place = place;
        if (existing.titleEl.textContent !== place._title) {
          existing.titleEl.textContent = place._title;
          existing.pillEl.setAttribute('aria-label', place._title);
        }
        return;
      }

      const coords = getPlaceCoords(place);
      if (!coords) return;

      const anchorEl = document.createElement('div');
      anchorEl.className = 'map-marker-anchor';

      const pillEl = document.createElement('button');
      pillEl.type = 'button';
      pillEl.className = 'map-pill-marker';
      pillEl.setAttribute('aria-label', place._title);

      const titleEl = document.createElement('span');
      titleEl.className = 'map-pill-marker__title';
      titleEl.textContent = place._title;

      pillEl.appendChild(titleEl);
      anchorEl.appendChild(pillEl);

      const entry = { anchorEl, pillEl, titleEl, place, marker: null };

      pillEl.addEventListener('click', (e) => {
        e.stopPropagation();
        selectPlace(entry.place, { fly: true });
      });

      const marker = new maplibregl.Marker({ element: anchorEl, anchor: 'bottom' })
        .setLngLat(coords)
        .addTo(map);

      entry.marker = marker;
      markersRef.current[key] = entry;
    });
  }, [visibleMapPlaces, isMapLoaded, selectPlace]);

  // 3. Подсветка активного маркера
  useEffect(() => {
    const activeKey = selectedPlace ? selectedPlace._key || getPlaceKey(selectedPlace) : null;
    Object.entries(markersRef.current).forEach(([key, { anchorEl, pillEl }]) => {
      const isActive = key === activeKey;
      pillEl.classList.toggle('map-pill-marker--active', isActive);
      anchorEl.style.zIndex = isActive ? '20' : '1';
    });
  }, [selectedPlace, visibleMapPlaces]);

  const toggleMapPoi = () => {
    const next = !showDefaultMapIcons;
    setShowDefaultMapIcons(next);
    const map = mapRef.current;
    if (!map) return;

    (map.getStyle().layers || []).forEach((layer) => {
      if (layer.id.toLowerCase().includes('poi')) {
        map.setLayoutProperty(layer.id, 'visibility', next ? 'visible' : 'none');
      }
    });
  };

  const handleResetCityView = () => {
    mapRef.current?.fitBounds(CITY_FIT_BOUNDS, {
      padding: getAdaptivePadding(),
      duration: 600,
    });
  };

  const handleGoToBelkino = () => {
    setView('map');
    requestAnimationFrame(() => {
      mapRef.current?.resize();
      mapRef.current?.flyTo({ center: BELKINO_COORDS, zoom: 14.3, duration: 850 });
    });
  };

  const handleEventSelect = (event) => {
    const lng = Number(event.location?.lng ?? event.lng);
    const lat = Number(event.location?.lat ?? event.lat);

    const syntheticPlace = {
      id: `event-${event.id ?? event.title}`,
      _key: `event-${event.id ?? event.title}`,
      _title: event.title,
      _tags:
        Array.isArray(event.tags) && event.tags.length > 0
          ? event.tags.slice(0, 2).map(capitalize)
          : ['Событие'],
      address: `${formatDateRu(event.date)}, ${event.time} · ${event.place}${event.price ? ` · ${event.price}` : ''}`,
      description: event.description || '',
      lng,
      lat,
    };

    setView('map');
    setCustomEventPlace(syntheticPlace);

    requestAnimationFrame(() => {
      mapRef.current?.resize();
      if (mapRef.current && Number.isFinite(lng) && Number.isFinite(lat)) {
        mapRef.current.flyTo({ center: [lng, lat], zoom: 14.5, duration: 800 });
      }
    });
  };

  const handleSharePlace = async (place) => {
    if (!place) return;
    const title = place._title || getRawPlaceTitle(place);
    const shareText = `${title} — Обнинск ближе`;

    try {
      if (navigator.share) {
        await navigator.share({ title, text: shareText, url: window.location.href });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(`${shareText} (${window.location.href})`);
        setShareFeedback('Скопировано');
        setTimeout(() => setShareFeedback(''), 1800);
      }
    } catch {
      // Отменено пользователем
    }
  };

  const handleOpenRoute = (place) => {
    const coords = getPlaceCoords(place);
    if (!coords) return;
    const [lng, lat] = coords;
    window.open(
      `https://yandex.ru/maps/?rtext=~${lat},${lng}&rtt=auto`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const mapCategoryCounts = useMemo(() => {
    const counts = { all: enrichedPlaces.length, favorites: 0 };
    ASSIGNABLE_CATEGORIES.forEach((id) => {
      counts[id] = 0;
    });
    enrichedPlaces.forEach((p) => {
      if (counts[p._categoryId] !== undefined) counts[p._categoryId] += 1;
      if (isFavorite(p._key)) counts.favorites += 1;
    });
    return counts;
  }, [enrichedPlaces, isFavorite]);

  const activePreview = selectedPlace?._preview || null;
  const detailTitle = selectedPlace?._title || 'Без названия';
  const detailAddress = activePreview?.address || selectedPlace?.address || 'Обнинск';
  const detailDescription =
    activePreview?.description ||
    selectedPlace?.description ||
    'Подробности и расписание уточняйте у организатора.';
  const detailRating = activePreview?.rating ?? selectedPlace?.rating;
  const detailTags = selectedPlace?._tags || ['Место'];
  const detailKey = selectedPlace?._key || '';

  return (
    <div className="page-shell">
      {/* Шапка */}
      <header className="top-nav">
        <button
          type="button"
          className="brand-pill"
          onClick={() => {
            setView('feed');
          }}
        >
          ОБНИНСК БЛИЖЕ
        </button>

        <nav className="nav-center" aria-label="Основная навигация">
          <button
            type="button"
            className={`nav-pill ${view === 'feed' ? 'nav-pill--active' : ''}`}
            onClick={() => setView('feed')}
          >
            Лента
          </button>
          <button
            type="button"
            className={`nav-pill ${view === 'map' ? 'nav-pill--active' : ''}`}
            onClick={() => setView('map')}
          >
            Карта
          </button>
        </nav>

        <button
          type="button"
          className={`nav-pill nav-calendar ${view === 'calendar' ? 'nav-pill--active' : ''}`}
          onClick={() => setView('calendar')}
        >
          Календарь
        </button>
      </header>

      <hr className="top-divider" />

      <main className="main-content">
        {/* ================= ЭКРАН «КАРТА» ================= */}
        <section className={`view-section ${view !== 'map' ? 'view-section--hidden' : ''}`}>
          <div className="page-hero">
            <h1 className="page-title">
              <span className="title-desktop">Места на карте Обнинска</span>
              <span className="title-mobile">Карта Обнинска</span>
            </h1>
            <p className="page-subtitle">
              <span className="title-desktop">
                Найди место для занятия или посмотри, где проходит событие.
              </span>
              <span className="title-mobile">
                Точки для спорта, хобби и отдыха с детьми.
              </span>
            </p>
          </div>

          <div className="chips-scroll" role="tablist" aria-label="Категории мест">
            {CATEGORY_CHIPS.map((chip) => {
              const count = mapCategoryCounts[chip.id] ?? 0;
              return (
                <button
                  key={chip.id}
                  type="button"
                  role="tab"
                  aria-selected={mapCategory === chip.id}
                  className={`pill-chip ${mapCategory === chip.id ? 'pill-chip--blue' : ''}`}
                  onClick={() => setMapCategory(chip.id)}
                >
                  {chip.label}
                  {count > 0 && <span className="pill-chip__count">{count}</span>}
                </button>
              );
            })}
          </div>

          <div className="map-layout">
            <div className="map-frame">
              <div ref={mapContainer} className="map-canvas" />

              <div className="map-top-controls">
                <button
                  type="button"
                  className="map-badge-btn"
                  onClick={handleResetCityView}
                  title="Показать весь Обнинск"
                >
                  Схема города
                </button>
                <button
                  type="button"
                  className={`map-badge-btn ${showDefaultMapIcons ? 'map-badge-btn--active' : ''}`}
                  onClick={toggleMapPoi}
                >
                  {showDefaultMapIcons ? 'Значки: вкл' : 'Значки: выкл'}
                </button>
              </div>

              {isLoadingPlaces && (
                <div className="map-loading-pill">Обновляем точки...</div>
              )}

              <div className="map-zoom-controls">
                <button
                  type="button"
                  className="zoom-circle-btn"
                  aria-label="Приблизить карту"
                  onClick={() => mapRef.current?.zoomIn()}
                >
                  +
                </button>
                <button
                  type="button"
                  className="zoom-circle-btn"
                  aria-label="Отдалить карту"
                  onClick={() => mapRef.current?.zoomOut()}
                >
                  −
                </button>
              </div>
            </div>

            <aside className="map-sidebar">
              <article className="detail-card">
                {selectedPlace ? (
                  <>
                    <div className="detail-card__top">
                      <div className="detail-card__tags">
                        {detailTags.map((tag, idx) => (
                          <span
                            key={`${tag}-${idx}`}
                            className={`small-pill ${idx === 0 ? 'small-pill--blue' : ''}`}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>

                      <button
                        type="button"
                        className={`fav-icon-btn ${isFavorite(detailKey) ? 'fav-icon-btn--active' : ''}`}
                        onClick={() => toggleFavorite(detailKey)}
                        aria-label="Добавить в избранное"
                        title="В избранное"
                      >
                        ★
                      </button>
                    </div>

                    <h2 className="detail-card__title">{detailTitle}</h2>
                    <p className="detail-card__meta">
                      {detailAddress}
                      {detailRating !== null && detailRating !== undefined
                        ? ` · ★ ${detailRating}`
                        : ''}
                    </p>

                    <p className="detail-card__desc">
                      {isLoadingPreview ? 'Загружаем описание...' : detailDescription}
                    </p>

                    <div className="detail-card__actions">
                      <button
                        type="button"
                        className="action-btn action-btn--dark"
                        onClick={() => handleOpenRoute(selectedPlace)}
                      >
                        Маршрут
                      </button>
                      <button
                        type="button"
                        className="action-btn action-btn--outline"
                        onClick={() => handleSharePlace(selectedPlace)}
                      >
                        {shareFeedback || 'Поделиться'}
                      </button>
                    </div>

                    <p className="detail-card__footnote">
                      Данные загружены из базы «Обнинск ближе»
                    </p>
                  </>
                ) : (
                  <p className="detail-card__empty">
                    {isLoadingPlaces
                      ? 'Загружаем точки Обнинска...'
                      : 'В этой категории пока нет точек. Попробуйте переключить вкладку.'}
                  </p>
                )}
              </article>

              <div className="promo-blue-card">
                <div className="promo-blue-card__text">
                  <h3>Город умных людей</h3>
                  <p>Наука, спорт и творчество в нескольких точках на карте</p>
                </div>
                <AtomIllustration className="promo-blue-card__atom" />
              </div>
            </aside>
          </div>
        </section>

        {/* ================= ЭКРАН «ЛЕНТА» ================= */}
        {view === 'feed' && (
          <section className="view-section">
            <div className="page-hero">
              <h1 className="page-title">
                <span className="title-desktop">Куда сходить в Обнинске</span>
                <span className="title-mobile">Лента Обнинска</span>
              </h1>
              <p className="page-subtitle">
                Планы на вечер, выходные и свободный час.
              </p>
            </div>

            {/* Ряд фильтров по дате */}
            <div className="chips-scroll">
              {FEED_DATE_CHIPS.map((chip) => {
                const isActive = feedDateFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    className={`pill-chip ${isActive ? 'pill-chip--dark' : ''}`}
                    onClick={() => {
                      if (chip.id === 'calendar') {
                        setView('calendar');
                      } else {
                        setFeedDateFilter((prev) => (prev === chip.id ? null : chip.id));
                      }
                    }}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {/* Ряд фильтров по категориям */}
            <div className="chips-scroll">
              {CATEGORY_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  className={`pill-chip ${feedCategory === chip.id ? 'pill-chip--blue' : ''}`}
                  onClick={() => setFeedCategory(chip.id)}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Двухколоночный баннер «Выходные в Белкино» + фото пруда */}
            <div className="hero-split">
              <div className="hero-feature-card">
                <div className="hero-feature-card__body">
                  <span className="hero-badge">ВЫБОР НА НЕДЕЛЮ</span>
                  <h2>
                    Выходные
                    <br />
                    в Белкино
                  </h2>
                  <p>Прогулка у пруда, встречи и время для своих.</p>
                  <button
                    type="button"
                    className="hero-cta-btn"
                    onClick={handleGoToBelkino}
                  >
                    Смотреть на карте
                  </button>
                </div>
              </div>

              <div className="hero-photo-card" onClick={handleGoToBelkino}>
                {!heroImgFailed ? (
                  <img
                    src={BELKINO_HERO_IMAGE}
                    alt="Закат у пруда в Белкинском парке Обнинска"
                    className="hero-photo-card__img"
                    onError={() => setHeroImgFailed(true)}
                  />
                ) : (
                  <div className="hero-photo-card__fallback">
                    <span>Положите картинку в public/belkino-hero.jpg</span>
                  </div>
                )}
              </div>
            </div>

            {/* Секция «Афиша» */}
            <h2 className="section-heading">Афиша</h2>

            {visibleFeedEvents.length === 0 ? (
              <p className="empty-state">
                {feedCategory === 'favorites'
                  ? 'В избранном пока пусто — нажмите ★ на любой карточке.'
                  : 'По выбранным фильтрам мероприятий пока нет.'}
              </p>
            ) : (
              <div className="afisha-grid">
                {visibleFeedEvents.map((ev, index) => {
                  const isBlue = index % 3 === 1;
                  const firstTag = capitalize(ev.tags?.[0] || 'Событие');
                  const fav = isFavorite(ev.id);

                  return (
                    <article
                      key={ev.id}
                      className={`afisha-card ${isBlue ? 'afisha-card--blue' : ''}`}
                      onClick={() => handleEventSelect(ev)}
                    >
                      <div>
                        <div className="afisha-card__head">
                          <span className="afisha-tag-pill">{firstTag}</span>
                          <span className="afisha-card__date">
                            {formatAfishaDate(ev.date, ev.time)}
                          </span>
                        </div>
                        <h3 className="afisha-card__title">{ev.title}</h3>
                      </div>

                      <div className="afisha-card__bottom">
                        <p className="afisha-card__meta">
                          {ev.place}
                          {ev.price ? ` · ${ev.price}` : ''}
                        </p>
                        <div className="afisha-card__actions">
                          <button
                            type="button"
                            className={`afisha-star-btn ${fav ? 'afisha-star-btn--active' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavorite(ev.id);
                            }}
                            aria-label="В избранное"
                            title="В избранное"
                          >
                            ★
                          </button>
                          <span className="afisha-card__arrow" aria-hidden="true">
                            ↗
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ================= ЭКРАН «КАЛЕНДАРЬ» ================= */}
        {view === 'calendar' && (
          <section className="view-section">
            <div className="page-hero">
              <h1 className="page-title">Календарь событий</h1>
              <p className="page-subtitle">
                Планы на вечер, выходные и свободный час.
              </p>
            </div>

            <CalendarView
              events={eventsData}
              onSelectEvent={handleEventSelect}
              isFavorite={isFavorite}
              onToggleFavorite={toggleFavorite}
            />
          </section>
        )}
      </main>

      <footer className="site-footer">
        <strong>Обнинск ближе</strong>
        <span>Независимый городской гид</span>
      </footer>
    </div>
  );
}