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

const CATEGORY_CHIPS = [
  {
    id: 'all',
    label: 'Все',
  },
  {
    id: 'sport',
    label: 'Спорт',
    keywords: ['sport', 'спорт', 'скалодром', 'бассейн', 'стадион', 'фитнес', 'каток', 'олимп'],
  },
  {
    id: 'hobby',
    label: 'Хобби',
    keywords: ['hobby', 'хобби', 'мастер', 'студия', 'глина', 'творч', 'клуб', 'кружок'],
  },
  {
    id: 'kids',
    label: 'С детьми',
    keywords: ['kids', 'park', 'дет', 'семейн', 'парк', 'площадк', 'белкин', 'зоо'],
  },
  {
    id: 'culture',
    label: 'Культура',
    keywords: ['culture', 'museum', 'science', 'культур', 'музей', 'театр', 'лекц', 'наук', 'аэс', 'библиотек', 'дом учёных'],
  },
  {
    id: 'favorites',
    label: '★ Избранное',
  },
];

// Тестовые категории для точек с бэкенда, у которых ещё не заполнено поле category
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

function getPlaceKey(place) {
  return String(place?.id ?? place?.title ?? place?.name ?? '');
}

function getRawPlaceTitle(place, preview = null) {
  const candidates = [
    preview?.title,
    preview?.name,
    preview?.object_name,
    place?.title,
    place?.name,
    place?.short_title,
    place?.object_name,
    place?.label,
  ];
  const found = candidates.find((v) => typeof v === 'string' && v.trim().length > 0);
  return found ? found.trim() : '';
}

function getPlaceCoords(place) {
  const lng = Number(place?.lng ?? place?.longitude ?? place?.lon);
  const lat = Number(place?.lat ?? place?.latitude);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return [lng, lat];
}

// Стабильный хэш по id/ключу, чтобы тестовая категория не прыгала при перерендере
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

// Определяем категорию из данных бэкенда; если её нет — выдаём стабильную тестовую
function resolvePlaceCategory(place, preview, index) {
  const rawCategory = String(place?.category || preview?.category || '').toLowerCase().trim();
  if (CATEGORY_LABELS[rawCategory]) {
    return rawCategory;
  }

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

  // Тестовое распределение по вкладкам, пока бэкенд не отдаёт явные категории
  const idx = getStableIndex(place?.id, index) % ASSIGNABLE_CATEGORIES.length;
  return ASSIGNABLE_CATEGORIES[idx];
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

  const [view, setView] = useState('map'); // 'map' | 'feed' | 'calendar'
  const [activeCategory, setActiveCategory] = useState('all');
  const [activeDateFilter, setActiveDateFilter] = useState('weekend');

  const [places, setPlaces] = useState([]);
  const [previewsById, setPreviewsById] = useState({});
  const [selectedPlaceKey, setSelectedPlaceKey] = useState(null);
  const [customEventPlace, setCustomEventPlace] = useState(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');

  const { toggleFavorite, isFavorite } = useFavorites();

  // Обогащаем все точки реальными названиями (из списка или превью) и категориями
  const enrichedPlaces = useMemo(() => {
    const rawList = Array.isArray(places) ? places : [];
    return rawList
      .filter((p) => p && p.visible !== false)
      .map((place, index) => {
        const key = getPlaceKey(place);
        const preview = place.id !== undefined && place.id !== null
          ? previewsById[String(place.id)]
          : null;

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
          _hasRealTitle: Boolean(getRawPlaceTitle(place, preview)),
          _categoryId: categoryId,
          _categoryLabel: categoryLabel,
          _tags: [categoryLabel, ...extraTags].slice(0, 2),
          _preview: preview,
        };
      });
  }, [places, previewsById]);

  // Отфильтрованный список точек под активную вкладку категории
  const visiblePlaces = useMemo(() => {
    if (activeCategory === 'all') return enrichedPlaces;
    if (activeCategory === 'favorites') {
      return enrichedPlaces.filter((p) => isFavorite(p._key));
    }
    return enrichedPlaces.filter((p) => p._categoryId === activeCategory);
  }, [enrichedPlaces, activeCategory, isFavorite]);

  // Текущая выбранная точка для карточки деталей
  const selectedPlace = useMemo(() => {
    if (customEventPlace) return customEventPlace;
    if (!selectedPlaceKey) return visiblePlaces[0] || null;
    return (
      visiblePlaces.find((p) => p._key === selectedPlaceKey) ||
      enrichedPlaces.find((p) => p._key === selectedPlaceKey) ||
      visiblePlaces[0] ||
      null
    );
  }, [customEventPlace, selectedPlaceKey, visiblePlaces, enrichedPlaces]);

  // Загрузка превью для конкретной выбранной точки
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

  // Если бэкенд в /objects не отдал названия — подтягиваем их из /preview в фоне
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

    return () => {
      controller.abort();
    };
  }, [places]);

  // Выбор точки (с карты или из ленты)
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

  // При переключении категории обновляем выбранную точку, если старая скрылась фильтром
  useEffect(() => {
    setCustomEventPlace(null);
    if (visiblePlaces.length === 0) {
      setSelectedPlaceKey(null);
      return;
    }
    const stillVisible = visiblePlaces.some((p) => p._key === selectedPlaceKey);
    if (!stillVisible) {
      setSelectedPlaceKey(visiblePlaces[0]._key);
      fetchPlacePreview(visiblePlaces[0]);
    }
  }, [activeCategory, visiblePlaces, selectedPlaceKey, fetchPlacePreview]);

  // 1. Инициализация карты MapLibre и загрузка объектов по текущим границам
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

  // Пересчёт размеров карты при возврате на вкладку «Карта»
  useEffect(() => {
    if (view === 'map' && mapRef.current) {
      requestAnimationFrame(() => {
        mapRef.current?.resize();
      });
    }
  }, [view]);

  // 2. Синхронизация маркеров на карте (обёртка под MapLibre + внутренняя кнопка-пилюля)
  useEffect(() => {
    const map = mapRef.current;
    if (!isMapLoaded || !map) return;

    const validPlaces = visiblePlaces.filter((place) => Boolean(getPlaceCoords(place)));
    const nextKeys = new Set(validPlaces.map((p) => p._key));

    // Удаляем маркеры, ушедшие из текущей категории или области карты
    Object.entries(markersRef.current).forEach(([key, entry]) => {
      if (!nextKeys.has(key)) {
        entry.marker.remove();
        delete markersRef.current[key];
      }
    });

    // Добавляем новые маркеры и обновляем текст у существующих (если название догрузилось из превью)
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

      // ВНЕШНЯЯ обёртка — её transform принадлежит ТОЛЬКО MapLibre (не плавает при зуме/сдвиге)
      const anchorEl = document.createElement('div');
      anchorEl.className = 'map-marker-anchor';

      // ВНУТРЕННЯЯ кнопка — отвечает за дизайн, hover и scale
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

      // anchor: 'bottom' привязывает острие хвостика пина ровно к координате [lng, lat]
      const marker = new maplibregl.Marker({ element: anchorEl, anchor: 'bottom' })
        .setLngLat(coords)
        .addTo(map);

      entry.marker = marker;
      markersRef.current[key] = entry;
    });
  }, [visiblePlaces, isMapLoaded, selectPlace]);

  // 3. Подсветка активного маркера (меняем класс на внутренней кнопке, не трогая transform обёртки)
  useEffect(() => {
    const activeKey = selectedPlace ? selectedPlace._key || getPlaceKey(selectedPlace) : null;
    Object.entries(markersRef.current).forEach(([key, { anchorEl, pillEl }]) => {
      const isActive = key === activeKey;
      pillEl.classList.toggle('map-pill-marker--active', isActive);
      anchorEl.style.zIndex = isActive ? '20' : '1';
    });
  }, [selectedPlace, visiblePlaces]);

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

  const handleEventSelect = (event) => {
    const lng = Number(event.location?.lng ?? event.lng);
    const lat = Number(event.location?.lat ?? event.lat);

    const syntheticPlace = {
      id: `event-${event.id ?? event.title}`,
      _key: `event-${event.id ?? event.title}`,
      _title: event.title,
      _tags: Array.isArray(event.tags) && event.tags.length > 0 ? event.tags.slice(0, 2) : ['Событие'],
      address: `${formatDateRu(event.date)}, ${event.time} · ${event.place}`,
      description: event.description || '',
      lng,
      lat,
    };

    setView('map');
    setCustomEventPlace(syntheticPlace);

    if (mapRef.current && Number.isFinite(lng) && Number.isFinite(lat)) {
      mapRef.current.flyTo({ center: [lng, lat], zoom: 14.5, duration: 800 });
    }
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

  // Счётчики точек по категориям для удобного тестирования вкладок
  const categoryCounts = useMemo(() => {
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
      <header className="top-nav">
        <button
          type="button"
          className="brand-pill"
          onClick={() => {
            setView('map');
            handleResetCityView();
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
              const count = categoryCounts[chip.id] ?? 0;
              return (
                <button
                  key={chip.id}
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === chip.id}
                  className={`pill-chip ${activeCategory === chip.id ? 'pill-chip--blue' : ''}`}
                  onClick={() => setActiveCategory(chip.id)}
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
                <span className="title-desktop">
                  Планы на вечер, выходные и свободный час.
                </span>
                <span className="title-mobile">
                  События, встречи и новые места рядом.
                </span>
              </p>
            </div>

            <div className="chips-scroll">
              {FEED_DATE_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  className={`pill-chip ${activeDateFilter === chip.id ? 'pill-chip--dark' : ''}`}
                  onClick={() => {
                    if (chip.id === 'calendar') {
                      setView('calendar');
                    } else {
                      setActiveDateFilter(chip.id);
                    }
                  }}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <div className="chips-scroll">
              {CATEGORY_CHIPS.map((chip) => {
                const count = categoryCounts[chip.id] ?? 0;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    className={`pill-chip ${activeCategory === chip.id ? 'pill-chip--blue' : ''}`}
                    onClick={() => setActiveCategory(chip.id)}
                  >
                    {chip.label}
                    {count > 0 && <span className="pill-chip__count">{count}</span>}
                  </button>
                );
              })}
            </div>

            <div className="hero-feature-card">
              <div className="hero-feature-card__body">
                <span className="hero-badge">ВЫБОР НА НЕДЕЛЮ</span>
                <h2>Выходные в Белкино</h2>
                <p>Прогулка у пруда, встречи и время для своих.</p>
                <button
                  type="button"
                  className="hero-cta-btn"
                  onClick={() => {
                    setView('map');
                    handleResetCityView();
                  }}
                >
                  Смотреть на карте
                </button>
              </div>
              <AtomIllustration className="hero-feature-card__atom" />
            </div>

            <h2 className="section-heading">
              {activeCategory === 'favorites'
                ? 'Избранные места'
                : activeCategory !== 'all'
                  ? CATEGORY_LABELS[activeCategory]
                  : activeDateFilter === 'today'
                    ? 'Места на сегодня'
                    : 'На выходных'}
            </h2>

            {isLoadingPlaces && visiblePlaces.length === 0 ? (
              <p className="empty-state">Загружаем места Обнинска...</p>
            ) : visiblePlaces.length === 0 ? (
              <p className="empty-state">
                {activeCategory === 'favorites'
                  ? 'В избранном пока пусто — нажмите ★ на любой карточке.'
                  : 'По выбранному фильтру пока нет точек. Попробуйте выбрать «Все».'}
              </p>
            ) : (
              <div className="feed-grid">
                {visiblePlaces.map((place, index) => {
                  const isAccent = index % 3 === 1;
                  const address = place._preview?.address || place.address;
                  const description = place._preview?.description || place.description;

                  return (
                    <article
                      key={place._key}
                      className={`feed-card ${isAccent ? 'feed-card--blue' : ''}`}
                      onClick={() => selectPlace(place, { fly: true, switchToMap: true })}
                    >
                      <div className="feed-card__head">
                        <span className="small-pill">{place._categoryLabel}</span>
                        <button
                          type="button"
                          className={`fav-icon-btn ${isFavorite(place._key) ? 'fav-icon-btn--active' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(place._key);
                          }}
                          aria-label="В избранное"
                        >
                          ★
                        </button>
                      </div>

                      <h3 className="feed-card__title">{place._title}</h3>

                      <div className="feed-card__footer">
                        <div className="feed-card__text">
                          {address && <p className="feed-card__meta">{address}</p>}
                          {description && <p className="feed-card__desc">{description}</p>}
                        </div>
                        <span className="feed-card__arrow" aria-hidden="true">
                          ↗
                        </span>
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
              <h1 className="page-title">Календарь Обнинска</h1>
              <p className="page-subtitle">
                Выберите дату, чтобы посмотреть ближайшие события и перейти к точке на карте.
              </p>
            </div>
            <div className="calendar-wrapper">
              <CalendarView events={eventsData} onSelectEvent={handleEventSelect} />
            </div>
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