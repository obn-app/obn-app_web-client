import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import obninskBorder from './obninsk_border.json';
import CalendarView from './components/CalendarView';
import { useFavorites } from './hooks/useFavorites';
import { dateKey, formatDateRu } from './utils/dates';
import {
  getMapObjects,
  getMapObjectPreview,
  getMapObjectBundle,
  getEvents,
  getEventBundle,
  getEventsWithDetails,
  isAbortError,
} from './api';
import './App.css';

const maplibregl = window.maplibregl;
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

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
const BELKINO_HERO_IMAGE = `${import.meta.env.BASE_URL}belkino-hero.jpg`;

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

const CATEGORY_LABELS = {
  sport: 'Спорт',
  hobby: 'Хобби',
  kids: 'С детьми',
  culture: 'Культура',
  museum: 'Культура',
  science: 'Наука',
  park: 'Парк',
  music: 'Музыка',
  theater: 'Театр',
  education: 'Лекция',
};

const FEED_DATE_CHIPS = [
  { id: 'today', label: 'Сегодня' },
  { id: 'weekend', label: 'На выходных' },
  { id: 'calendar', label: 'Выбрать дату' },
];

const WEEKDAY_LABELS = {
  mon: 'Пн',
  monday: 'Пн',
  tue: 'Вт',
  tuesday: 'Вт',
  wed: 'Ср',
  wednesday: 'Ср',
  thu: 'Чт',
  thursday: 'Чт',
  fri: 'Пт',
  friday: 'Пт',
  sat: 'Сб',
  saturday: 'Сб',
  sun: 'Вс',
  sunday: 'Вс',
};

const MOVE_DEBOUNCE_MS = 350;

function getPlaceKey(place) {
  return String(place?.id ?? '');
}

function getPlaceCoords(place) {
  const lng = Number(place?.lng ?? place?.lon ?? place?.location?.lng);
  const lat = Number(place?.lat ?? place?.location?.lat);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return [lng, lat];
}

function resolveImageUrl(path) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path) || path.startsWith('data:')) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE ? `${API_BASE}${normalized}` : normalized;
}

function formatWorkingHours(workingHours) {
  if (!workingHours) return [];
  if (typeof workingHours === 'string') {
    return workingHours.split('\n').map((s) => s.trim()).filter(Boolean);
  }
  if (Array.isArray(workingHours)) {
    return workingHours
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const day = item.day || item.label || '';
          const hours = item.hours || item.time || item.value || '';
          return [day, hours].filter(Boolean).join(': ');
        }
        return '';
      })
      .filter(Boolean);
  }
  if (typeof workingHours === 'object') {
    return Object.entries(workingHours)
      .map(([k, v]) => {
        const label = WEEKDAY_LABELS[k.toLowerCase()] || k;
        const val = typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '');
        return val ? `${label}: ${val}` : '';
      })
      .filter(Boolean);
  }
  return [];
}

function formatCommentDate(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function formatTimeHHMM(date) {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function adaptApiEventToUi(ev) {
  if (!ev || !ev.id) return null;

  const startDate = ev.startsAt ? new Date(ev.startsAt) : null;
  const hasValidStart = Boolean(startDate && !Number.isNaN(startDate.getTime()));

  const endDate = ev.endsAt ? new Date(ev.endsAt) : null;
  const hasValidEnd = Boolean(endDate && !Number.isNaN(endDate.getTime()));

  const dateStr = hasValidStart ? dateKey(startDate) : '';
  const timeStr = hasValidStart ? formatTimeHHMM(startDate) : '';
  const endTimeStr = hasValidEnd ? formatTimeHHMM(endDate) : '';

  const slug = ev.categorySlug ? String(ev.categorySlug).toLowerCase() : null;
  const slugLabel = slug ? (CATEGORY_LABELS[slug] || capitalize(slug)) : null;

  return {
    id: String(ev.id),
    title: ev.title || 'Мероприятие',
    shortDescription: ev.shortDescription ?? null,
    description: ev.description || ev.shortDescription || '',
    date: dateStr,
    time: timeStr,
    endTime: endTimeStr,
    startsAt: ev.startsAt ?? null,
    endsAt: ev.endsAt ?? null,
    placeId: ev.placeId ?? null,
    place: ev.placeId ? 'Площадка на карте' : '',
    location: ev.hasCoords ? { lng: ev.lng, lat: ev.lat } : null,
    lng: ev.lng,
    lat: ev.lat,
    hasCoords: ev.hasCoords,
    categorySlug: slug,
    tags: slugLabel ? [slugLabel] : ['Событие'],
    yandexMapsUrl: ev.yandexMapsUrl || null,
    ticketsUrl: ev.ticketsUrl || null,
    price: ev.ticketsUrl ? 'по билетам' : '',
    status: ev.status ?? null,
  };
}

function buildEventView(event = null, bundle = null) {
  const info = bundle?.info || null;
  const mapObject = bundle?.mapObject || null;

  const startDate = info?.startsAt ? new Date(info.startsAt) : null;
  const hasValidStart = Boolean(startDate && !Number.isNaN(startDate.getTime()));
  const endDate = info?.endsAt ? new Date(info.endsAt) : null;
  const hasValidEnd = Boolean(endDate && !Number.isNaN(endDate.getTime()));

  const evDate = hasValidStart ? dateKey(startDate) : (event?.date || '');
  const evTime = hasValidStart ? formatTimeHHMM(startDate) : (event?.time || '');
  const evEndTime = hasValidEnd ? formatTimeHHMM(endDate) : (event?.endTime || '');

  const datePart = evDate ? formatDateRu(evDate) : '';
  const timePart = evTime ? (evEndTime ? `${evTime}–${evEndTime}` : evTime) : '';
  const venuePart = mapObject?.name || event?.place || '';
  const addressPart = mapObject?.address || '';

  const metaParts = [
    [datePart, timePart].filter(Boolean).join(', '),
    venuePart,
    addressPart && addressPart !== venuePart ? addressPart : '',
  ].filter(Boolean);

  const lng = Number(mapObject?.lng ?? event?.location?.lng ?? event?.lng);
  const lat = Number(mapObject?.lat ?? event?.location?.lat ?? event?.lat);
  const hasCoords = Number.isFinite(lng) && Number.isFinite(lat);

  const tagsFromBundle = Array.isArray(mapObject?.categories)
    ? mapObject.categories.map((c) => c.name).filter(Boolean)
    : [];

  const tags =
    tagsFromBundle.length > 0
      ? tagsFromBundle.slice(0, 3)
      : Array.isArray(event?.tags) && event.tags.length > 0
        ? event.tags.slice(0, 2).map(capitalize)
        : [];

  const eventId = String(info?.id || event?.id || '');

  return {
    id: eventId,
    title: info?.title || event?.title || '',
    meta: metaParts.join(' · '),
    shortDescription: info?.shortDescription || event?.shortDescription || info?.description || event?.description || '',
    description: info?.description || info?.shortDescription || event?.description || '',
    tags,
    mapObject,
    yandexMapsUrl: info?.yandexMapsUrl || mapObject?.yandexMapsUrl || event?.yandexMapsUrl || null,
    ticketsUrl: info?.ticketsUrl || event?.ticketsUrl || null,
    lng: hasCoords ? lng : null,
    lat: hasCoords ? lat : null,
  };
}

function matchesEventCategory(ev, categoryId, isFavorite) {
  if (categoryId === 'all') return true;
  if (categoryId === 'favorites') return isFavorite(ev.id);

  const chip = CATEGORY_CHIPS.find((c) => c.id === categoryId);
  if (!chip?.keywords) return true;

  const haystack = [
    ev.categorySlug,
    ev.title,
    ev.shortDescription,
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

function formatAfishaDate(dateStr, time) {
  if (!dateStr) return time || '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(date);
  const weekdayCap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const month = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(date);
  const monthCap = month.charAt(0).toUpperCase() + month.slice(1);
  return `${weekdayCap}, ${d} ${monthCap}${time ? ` · ${time}` : ''}`;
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
  const eventMarkersRef = useRef({});
  const eventsByIdRef = useRef({});

  const objectsAbortRef = useRef(null);
  const previewAbortRef = useRef(null);
  const fullInfoAbortRef = useRef(null);
  const mapEventsAbortRef = useRef(null);
  const eventBundleAbortRef = useRef(null);

  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [isLoadingPlaces, setIsLoadingPlaces] = useState(false);
  const [placesError, setPlacesError] = useState('');

  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [eventsError, setEventsError] = useState('');

  const [showDefaultMapIcons, setShowDefaultMapIcons] = useState(false);
  const [showEventMarkers, setShowEventMarkers] = useState(true);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const [view, setView] = useState('feed'); // 'feed' | 'map' | 'calendar'
  const [mapCategory, setMapCategory] = useState('all');
  const [feedCategory, setFeedCategory] = useState('all');
  const [feedDateFilter, setFeedDateFilter] = useState(null);

  const [places, setPlaces] = useState([]);
  const [rawApiEvents, setRawApiEvents] = useState([]);
  const [mapEventPoints, setMapEventPoints] = useState([]);

  // Выбранный элемент в боковой карточке (без кэша — перезапрашивается при каждом клике)
  const [selectedTarget, setSelectedTarget] = useState(null);
  // { kind: 'object', place } | { kind: 'event', eventId, initialEvent }

  const [selectedPreview, setSelectedPreview] = useState(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const [selectedEventBundle, setSelectedEventBundle] = useState(null);
  const [isLoadingEventDetails, setIsLoadingEventDetails] = useState(false);
  const [eventDetailsError, setEventDetailsError] = useState('');

  const [shareFeedback, setShareFeedback] = useState('');

  // Большая модальная карточка полной информации
  const [fullModal, setFullModal] = useState({
    open: false,
    kind: null, // 'object' | 'event'
    target: null,
    bundle: null,
    loading: false,
    error: '',
  });

  const { toggleFavorite, isFavorite } = useFavorites();

  // Нормализованные события для «Афиши» и «Календаря» (только с бэкенда)
  const events = useMemo(() => {
    return rawApiEvents.map(adaptApiEventToUi).filter(Boolean);
  }, [rawApiEvents]);

  const eventsById = useMemo(() => {
    const map = {};
    events.forEach((ev) => {
      if (ev?.id) map[String(ev.id)] = ev;
    });
    return map;
  }, [events]);

  useEffect(() => {
    eventsByIdRef.current = eventsById;
  }, [eventsById]);

  // Загрузка списка событий для «Ленты (Афиши)» и «Календаря»
  useEffect(() => {
    const controller = new AbortController();

    async function loadCityEvents() {
      setIsLoadingEvents(true);
      setEventsError('');
      try {
        const detailedEvents = await getEventsWithDetails({
          limit: 100,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        setRawApiEvents(Array.isArray(detailedEvents) ? detailedEvents : []);
      } catch (err) {
        if (isAbortError(err)) return;
        console.error('Ошибка загрузки мероприятий:', err);
        setRawApiEvents([]);
        setEventsError(err.message || 'Не удалось загрузить мероприятия');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingEvents(false);
        }
      }
    }

    loadCityEvents();
    return () => controller.abort();
  }, []);

  const visibleMapPlaces = useMemo(() => {
    if (mapCategory === 'favorites') {
      return places.filter((p) => isFavorite(getPlaceKey(p)));
    }
    return places;
  }, [places, mapCategory, isFavorite]);

  const visibleFeedEvents = useMemo(() => {
    return events
      .filter((ev) => matchesEventDateFilter(ev, feedDateFilter))
      .filter((ev) => matchesEventCategory(ev, feedCategory, isFavorite));
  }, [events, feedDateFilter, feedCategory, isFavorite]);

  const calendarEvents = useMemo(() => {
    return events.filter((ev) => Boolean(ev?.date));
  }, [events]);

  // Клик по синему кружочку объекта карты -> ВСЕГДА живой запрос /preview/
  const selectPlace = useCallback(async (place, { fly = false, switchToMap = false } = {}) => {
    if (!place?.id) return;
    if (switchToMap) setView('map');

    eventBundleAbortRef.current?.abort();
    previewAbortRef.current?.abort();

    const controller = new AbortController();
    previewAbortRef.current = controller;

    setSelectedTarget({ kind: 'object', place });
    setSelectedEventBundle(null);
    setEventDetailsError('');
    setIsLoadingEventDetails(false);

    setSelectedPreview(null);
    setPreviewError('');
    setIsLoadingPreview(true);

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

    try {
      const preview = await getMapObjectPreview(place.id, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setSelectedPreview(preview);
    } catch (err) {
      if (isAbortError(err)) return;
      console.error(`Ошибка загрузки превью объекта ${place.id}:`, err);
      setPreviewError(err.message || 'Не удалось загрузить превью объекта');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoadingPreview(false);
      }
    }
  }, []);

  // Клик по оранжевому кружочку или карточке события -> ВСЕГДА живой запрос /events/{id}/ + /map-objects/
  const handleEventSelect = useCallback(async (eventOrPoint) => {
    if (!eventOrPoint?.id) return;

    const eventId = String(eventOrPoint.id);
    const knownEvent = eventsByIdRef.current[eventId] || eventOrPoint;

    previewAbortRef.current?.abort();
    eventBundleAbortRef.current?.abort();

    const controller = new AbortController();
    eventBundleAbortRef.current = controller;

    setView('map');
    setSelectedTarget({ kind: 'event', eventId, initialEvent: knownEvent });
    setSelectedPreview(null);
    setPreviewError('');
    setIsLoadingPreview(false);

    setSelectedEventBundle(null);
    setEventDetailsError('');
    setIsLoadingEventDetails(true);

    const flyToCoords = (lng, lat) => {
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
      requestAnimationFrame(() => {
        mapRef.current?.resize();
        mapRef.current?.flyTo({
          center: [lng, lat],
          zoom: Math.max(mapRef.current.getZoom(), 14.5),
          duration: 800,
        });
      });
    };

    const initialCoords = getPlaceCoords(knownEvent);
    if (initialCoords) {
      flyToCoords(initialCoords[0], initialCoords[1]);
    } else {
      requestAnimationFrame(() => mapRef.current?.resize());
    }

    try {
      const bundle = await getEventBundle(eventId, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      setSelectedEventBundle(bundle);

      if (!initialCoords && bundle.mapObject?.hasCoords) {
        flyToCoords(bundle.mapObject.lng, bundle.mapObject.lat);
      }
    } catch (err) {
      if (isAbortError(err)) return;
      console.error(`Ошибка загрузки мероприятия ${eventId}:`, err);
      setEventDetailsError(err.message || 'Не удалось загрузить информацию о мероприятии');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoadingEventDetails(false);
      }
    }
  }, []);

  // Клик по кнопке «Полная информация» -> ВСЕГДА живой запрос на бэкенд
  const handleOpenFullInfo = useCallback(async () => {
    if (!selectedTarget) return;

    fullInfoAbortRef.current?.abort();
    const controller = new AbortController();
    fullInfoAbortRef.current = controller;

    if (selectedTarget.kind === 'object') {
      const { place } = selectedTarget;
      setFullModal({
        open: true,
        kind: 'object',
        target: place,
        bundle: null,
        loading: true,
        error: '',
      });

      try {
        const bundle = await getMapObjectBundle(place.id, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        setFullModal((prev) => ({
          ...prev,
          bundle,
          loading: false,
          error: '',
        }));
      } catch (err) {
        if (isAbortError(err)) return;
        console.error(`Ошибка загрузки полной информации объекта ${place.id}:`, err);
        setFullModal((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Не удалось загрузить полную информацию об объекте.',
        }));
      }
      return;
    }

    if (selectedTarget.kind === 'event') {
      const { eventId, initialEvent } = selectedTarget;
      setFullModal({
        open: true,
        kind: 'event',
        target: initialEvent,
        bundle: null,
        loading: true,
        error: '',
      });

      try {
        const bundle = await getEventBundle(eventId, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        setFullModal((prev) => ({
          ...prev,
          bundle,
          loading: false,
          error: '',
        }));
      } catch (err) {
        if (isAbortError(err)) return;
        console.error(`Ошибка загрузки полной информации события ${eventId}:`, err);
        setFullModal((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Не удалось загрузить информацию о мероприятии.',
        }));
      }
    }
  }, [selectedTarget]);

  const handleCloseFullModal = useCallback(() => {
    fullInfoAbortRef.current?.abort();
    setFullModal({
      open: false,
      kind: null,
      target: null,
      bundle: null,
      loading: false,
      error: '',
    });
  }, []);

  useEffect(() => {
    if (!fullModal.open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') handleCloseFullModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullModal.open, handleCloseFullModal]);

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
      setPlacesError('');
      try {
        const list = await getMapObjects({
          bounds,
          filters: { limit: 200 },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        setPlaces(Array.isArray(list) ? list : []);
      } catch (err) {
        if (isAbortError(err)) return;
        console.error('Ошибка загрузки объектов карты:', err);
        setPlaces([]);
        setPlacesError(err.message || 'Не удалось загрузить объекты карты');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingPlaces(false);
        }
      }
    };

    const loadMapEvents = async (bounds, zoom) => {
      mapEventsAbortRef.current?.abort();
      const controller = new AbortController();
      mapEventsAbortRef.current = controller;

      try {
        const points = await getEvents({
          bounds,
          zoom,
          limit: 200,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        setMapEventPoints(points.filter((ev) => ev.hasCoords));
      } catch (err) {
        if (isAbortError(err)) return;
        console.error('Ошибка загрузки маркеров мероприятий для карты:', err);
        setMapEventPoints([]);
      }
    };

    const handleMapMoveEnd = () => {
      clearTimeout(moveDebounceTimer);
      moveDebounceTimer = setTimeout(() => {
        const currentBounds = map.getBounds();
        const currentZoom = map.getZoom();
        loadObjects(currentBounds);
        loadMapEvents(currentBounds, currentZoom);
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
            showDefaultMapIcons ? 'visible' : 'none',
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
      const initialBounds = map.getBounds();
      const initialZoom = map.getZoom();
      loadObjects(initialBounds);
      loadMapEvents(initialBounds, initialZoom);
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
      fullInfoAbortRef.current?.abort();
      mapEventsAbortRef.current?.abort();
      eventBundleAbortRef.current?.abort();

      Object.values(markersRef.current).forEach(({ marker }) => marker.remove());
      markersRef.current = {};

      Object.values(eventMarkersRef.current).forEach(({ marker }) => marker.remove());
      eventMarkersRef.current = {};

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

  // 2. Синхронизация кружочков ОБЪЕКТОВ КАРТЫ (синие)
  useEffect(() => {
    const map = mapRef.current;
    if (!isMapLoaded || !map) return;

    const validPlaces = visibleMapPlaces.filter((place) => Boolean(getPlaceCoords(place)));
    const nextKeys = new Set(validPlaces.map(getPlaceKey));

    Object.entries(markersRef.current).forEach(([key, entry]) => {
      if (!nextKeys.has(key)) {
        entry.marker.remove();
        delete markersRef.current[key];
      }
    });

    validPlaces.forEach((place) => {
      const key = getPlaceKey(place);
      const existing = markersRef.current[key];

      if (existing) {
        existing.place = place;
        return;
      }

      const coords = getPlaceCoords(place);
      if (!coords) return;

      const anchorEl = document.createElement('div');
      anchorEl.className = 'map-dot-anchor';

      const dotEl = document.createElement('button');
      dotEl.type = 'button';
      dotEl.className = 'map-dot-marker map-dot-marker--object';
      dotEl.setAttribute('aria-label', place.name || 'Объект карты');

      anchorEl.appendChild(dotEl);

      const entry = { anchorEl, dotEl, place, marker: null };

      dotEl.addEventListener('click', (e) => {
        e.stopPropagation();
        selectPlace(entry.place, { fly: true });
      });

      const marker = new maplibregl.Marker({ element: anchorEl, anchor: 'center' })
        .setLngLat(coords)
        .addTo(map);

      entry.marker = marker;
      markersRef.current[key] = entry;
    });
  }, [visibleMapPlaces, isMapLoaded, selectPlace]);

  // 3. Синхронизация кружочков СОБЫТИЙ (оранжевые)
  useEffect(() => {
    const map = mapRef.current;
    if (!isMapLoaded || !map) return;

    const visibleEventPoints = showEventMarkers
      ? mapEventPoints.filter((pt) => {
          if (!pt.hasCoords) return false;
          const known = eventsById[pt.id];
          if (mapCategory === 'all') return true;
          if (mapCategory === 'favorites') return isFavorite(pt.id);
          return matchesEventCategory(
            known || { id: pt.id, categorySlug: pt.categorySlug, tags: [] },
            mapCategory,
            isFavorite,
          );
        })
      : [];

    const nextKeys = new Set(visibleEventPoints.map((pt) => `event-${pt.id}`));

    Object.entries(eventMarkersRef.current).forEach(([key, entry]) => {
      if (!nextKeys.has(key)) {
        entry.marker.remove();
        delete eventMarkersRef.current[key];
      }
    });

    visibleEventPoints.forEach((point) => {
      const key = `event-${point.id}`;
      const knownEvent = eventsById[point.id];
      const label = knownEvent?.title || 'Событие';

      const existing = eventMarkersRef.current[key];
      if (existing) {
        existing.point = point;
        existing.dotEl.setAttribute('aria-label', label);
        existing.dotEl.setAttribute('title', label);
        return;
      }

      const anchorEl = document.createElement('div');
      anchorEl.className = 'map-dot-anchor';

      const dotEl = document.createElement('button');
      dotEl.type = 'button';
      dotEl.className = 'map-dot-marker map-dot-marker--event';
      dotEl.setAttribute('aria-label', label);
      dotEl.setAttribute('title', label);

      anchorEl.appendChild(dotEl);

      const entry = { anchorEl, dotEl, point, marker: null };

      dotEl.addEventListener('click', (e) => {
        e.stopPropagation();
        handleEventSelect(entry.point);
      });

      const marker = new maplibregl.Marker({ element: anchorEl, anchor: 'center' })
        .setLngLat([point.lng, point.lat])
        .addTo(map);

      entry.marker = marker;
      eventMarkersRef.current[key] = entry;
    });
  }, [
    mapEventPoints,
    showEventMarkers,
    mapCategory,
    eventsById,
    isMapLoaded,
    isFavorite,
    handleEventSelect,
  ]);

  // 4. Подсветка активного кружочка
  useEffect(() => {
    const activeObjectKey =
      selectedTarget?.kind === 'object' ? getPlaceKey(selectedTarget.place) : null;
    const activeEventKey =
      selectedTarget?.kind === 'event' ? `event-${selectedTarget.eventId}` : null;

    Object.entries(markersRef.current).forEach(([key, { anchorEl, dotEl }]) => {
      const isActive = key === activeObjectKey;
      dotEl.classList.toggle('map-dot-marker--active', isActive);
      anchorEl.style.zIndex = isActive ? '25' : '2';
    });

    Object.entries(eventMarkersRef.current).forEach(([key, { anchorEl, dotEl }]) => {
      const isActive = key === activeEventKey;
      dotEl.classList.toggle('map-dot-marker--active', isActive);
      anchorEl.style.zIndex = isActive ? '30' : '5';
    });
  }, [selectedTarget, visibleMapPlaces, mapEventPoints]);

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

  const handleShare = async (title) => {
    const label = title || 'Обнинск ближе';
    const shareText = `${label} — Обнинск ближе`;

    try {
      if (navigator.share) {
        await navigator.share({ title: label, text: shareText, url: window.location.href });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(`${shareText} (${window.location.href})`);
        setShareFeedback('Скопировано');
        setTimeout(() => setShareFeedback(''), 1800);
      }
    } catch {
      // Отменено пользователем
    }
  };

  const handleOpenRoute = ({ yandexMapsUrl, coords }) => {
    if (yandexMapsUrl) {
      window.open(yandexMapsUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (!coords) return;
    const [lng, lat] = coords;
    window.open(
      `https://yandex.ru/maps/?rtext=~${lat},${lng}&rtt=auto`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  // Сборка данных для боковой карточки
  const isEventSelected = selectedTarget?.kind === 'event';
  const isObjectSelected = selectedTarget?.kind === 'object';

  const eventSidebarView = isEventSelected
    ? buildEventView(selectedTarget.initialEvent, selectedEventBundle)
    : null;

  const sidebarTitle = isEventSelected
    ? eventSidebarView?.title || (isLoadingEventDetails ? 'Загружаем...' : 'Мероприятие')
    : selectedPreview?.name || (isLoadingPreview ? 'Загружаем...' : 'Объект карты');

  const sidebarMeta = isEventSelected
    ? eventSidebarView?.meta || ''
    : selectedPreview?.address || '';

  const sidebarShortDesc = isEventSelected
    ? eventSidebarView?.shortDescription || ''
    : selectedPreview?.shortDescription || '';

  const sidebarPreviewImg = isObjectSelected && selectedPreview?.imageUrl
    ? resolveImageUrl(selectedPreview.imageUrl)
    : '';

  const sidebarTags = isEventSelected
    ? eventSidebarView?.tags || []
    : Array.isArray(selectedPreview?.categories)
      ? selectedPreview.categories.map((c) => c.name).filter(Boolean)
      : [];

  const sidebarFavKey = isEventSelected
    ? selectedTarget.eventId
    : isObjectSelected
      ? getPlaceKey(selectedTarget.place)
      : '';

  const sidebarYandexUrl = isEventSelected
    ? eventSidebarView?.yandexMapsUrl
    : selectedPreview?.yandexMapsUrl || null;

  const sidebarCoords = isEventSelected
    ? (eventSidebarView?.lng !== null && eventSidebarView?.lat !== null
        ? [eventSidebarView.lng, eventSidebarView.lat]
        : null)
    : isObjectSelected
      ? getPlaceCoords(selectedTarget.place)
      : null;

  const sidebarTicketsUrl = isEventSelected ? eventSidebarView?.ticketsUrl : null;
  const sidebarLoading = isEventSelected ? isLoadingEventDetails : isLoadingPreview;
  const sidebarError = isEventSelected ? eventDetailsError : previewError;

  // Данные для большой модальной карточки
  const modalObjectInfo = fullModal.kind === 'object' ? fullModal.bundle?.info || null : null;
  const modalComments = fullModal.kind === 'object' ? fullModal.bundle?.comments || [] : [];
  const modalEvents = fullModal.kind === 'object' ? fullModal.bundle?.events || [] : [];
  const modalWorkingHours = formatWorkingHours(modalObjectInfo?.workingHours);
  const modalImages = Array.isArray(modalObjectInfo?.images)
    ? modalObjectInfo.images.map((img) => ({ ...img, url: resolveImageUrl(img.storagePath) }))
    : [];

  const modalEventView = fullModal.kind === 'event'
    ? buildEventView(fullModal.target, fullModal.bundle)
    : null;

  return (
    <div className="page-shell">
      {/* Шапка */}
      <header className="top-nav">
        <button
          type="button"
          className="brand-pill"
          onClick={() => setView('feed')}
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
                Нажмите на кружочек на карте, чтобы увидеть краткое описание места или события.
              </span>
              <span className="title-mobile">
                Нажмите на точку на карте для просмотра описания.
              </span>
            </p>
          </div>

          <div className="chips-scroll" role="tablist" aria-label="Фильтры карты">
            {CATEGORY_CHIPS.map((chip) => (
              <button
                key={chip.id}
                type="button"
                role="tab"
                aria-selected={mapCategory === chip.id}
                className={`pill-chip ${mapCategory === chip.id ? 'pill-chip--blue' : ''}`}
                onClick={() => setMapCategory(chip.id)}
              >
                {chip.label}
              </button>
            ))}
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
                  className={`map-badge-btn ${showEventMarkers ? 'map-badge-btn--active' : ''}`}
                  onClick={() => setShowEventMarkers((prev) => !prev)}
                >
                  {showEventMarkers ? 'События: вкл' : 'События: выкл'}
                </button>
                <button
                  type="button"
                  className={`map-badge-btn ${showDefaultMapIcons ? 'map-badge-btn--active' : ''}`}
                  onClick={toggleMapPoi}
                >
                  {showDefaultMapIcons ? 'Значки: вкл' : 'Значки: выкл'}
                </button>
              </div>

              <div className="map-legend" aria-label="Обозначения на карте">
                <span className="map-legend__item">
                  <span className="map-legend__dot map-legend__dot--object" />
                  Объекты
                </span>
                <span className="map-legend__item">
                  <span className="map-legend__dot map-legend__dot--event" />
                  События
                </span>
              </div>

              {isLoadingPlaces && (
                <div className="map-loading-pill">Обновляем точки...</div>
              )}

              {placesError && !isLoadingPlaces && (
                <div className="map-error-pill">{placesError}</div>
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
                {selectedTarget ? (
                  <>
                    <div className="detail-card__top">
                      <div className="detail-card__tags">
                        <span
                          className={`small-pill ${
                            isEventSelected ? 'small-pill--event' : 'small-pill--blue'
                          }`}
                        >
                          {isEventSelected ? 'Событие' : 'Объект'}
                        </span>
                        {sidebarTags.map((tag, idx) => (
                          <span key={`${tag}-${idx}`} className="small-pill">
                            {tag}
                          </span>
                        ))}
                      </div>

                      <button
                        type="button"
                        className={`fav-icon-btn ${isFavorite(sidebarFavKey) ? 'fav-icon-btn--active' : ''}`}
                        onClick={() => toggleFavorite(sidebarFavKey)}
                        aria-label="Добавить в избранное"
                        title="В избранное"
                      >
                        ★
                      </button>
                    </div>

                    {sidebarPreviewImg && (
                      <div className="detail-card__preview-img-wrap">
                        <img
                          src={sidebarPreviewImg}
                          alt={sidebarTitle}
                          className="detail-card__preview-img"
                          onError={(e) => {
                            e.currentTarget.parentElement.style.display = 'none';
                          }}
                        />
                      </div>
                    )}

                    <h2 className="detail-card__title">{sidebarTitle}</h2>

                    {sidebarMeta && <p className="detail-card__meta">{sidebarMeta}</p>}

                    {sidebarLoading ? (
                      <p className="detail-card__desc">Загружаем данные...</p>
                    ) : sidebarError ? (
                      <p className="detail-card__error">{sidebarError}</p>
                    ) : sidebarShortDesc ? (
                      <p className="detail-card__desc">{sidebarShortDesc}</p>
                    ) : null}

                    <div className="detail-card__actions">
                      <button
                        type="button"
                        className="action-btn action-btn--blue"
                        onClick={handleOpenFullInfo}
                      >
                        Полная информация
                      </button>
                      {(sidebarYandexUrl || sidebarCoords) && (
                        <button
                          type="button"
                          className="action-btn action-btn--dark"
                          onClick={() =>
                            handleOpenRoute({
                              yandexMapsUrl: sidebarYandexUrl,
                              coords: sidebarCoords,
                            })
                          }
                        >
                          Маршрут
                        </button>
                      )}
                      {sidebarTicketsUrl && (
                        <a
                          href={sidebarTicketsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="action-btn action-btn--outline"
                        >
                          Билеты
                        </a>
                      )}
                      <button
                        type="button"
                        className="action-btn action-btn--outline"
                        onClick={() => handleShare(sidebarTitle)}
                      >
                        {shareFeedback || 'Поделиться'}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="detail-card__empty">
                    <p>
                      {isLoadingPlaces
                        ? 'Загружаем точки Обнинска...'
                        : 'Нажмите на любой кружочек на карте, чтобы посмотреть краткое описание.'}
                    </p>
                    <div className="detail-card__legend-hint">
                      <span>
                        <i className="map-legend__dot map-legend__dot--object" /> Синие — объекты карты
                      </span>
                      <span>
                        <i className="map-legend__dot map-legend__dot--event" /> Оранжевые — события
                      </span>
                    </div>
                  </div>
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
                    <span>Белкинский парк</span>
                  </div>
                )}
              </div>
            </div>

            <h2 className="section-heading">Афиша</h2>

            {isLoadingEvents ? (
              <p className="empty-state">Загружаем мероприятия...</p>
            ) : eventsError ? (
              <p className="empty-state detail-card__error">{eventsError}</p>
            ) : visibleFeedEvents.length === 0 ? (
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
                          {[ev.place, ev.price].filter(Boolean).join(' · ')}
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

            {eventsError && <p className="empty-state detail-card__error">{eventsError}</p>}

            <CalendarView
              events={calendarEvents}
              onSelectEvent={handleEventSelect}
              isFavorite={isFavorite}
              onToggleFavorite={toggleFavorite}
            />
          </section>
        )}
      </main>

      {/* ================= БОЛЬШАЯ КАРТОЧКА ПОЛНОЙ ИНФОРМАЦИИ ================= */}
      {fullModal.open && (
        <div
          className="full-card-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={handleCloseFullModal}
        >
          <article
            className="full-card-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="full-card-modal__header">
              <div className="detail-card__tags">
                <span
                  className={`small-pill ${
                    fullModal.kind === 'event' ? 'small-pill--event' : 'small-pill--blue'
                  }`}
                >
                  {fullModal.kind === 'event' ? 'Событие' : 'Объект карты'}
                </span>
                {(fullModal.kind === 'object'
                  ? (modalObjectInfo?.categories || []).map((c) => c.name)
                  : modalEventView?.tags || []
                ).map((tag, idx) => (
                  <span key={`${tag}-${idx}`} className="small-pill">
                    {tag}
                  </span>
                ))}
              </div>

              <button
                type="button"
                className="full-card-modal__close"
                onClick={handleCloseFullModal}
                aria-label="Закрыть"
              >
                ✕
              </button>
            </div>

            {fullModal.loading ? (
              <div className="full-card-modal__loading">
                Загружаем полную информацию...
              </div>
            ) : fullModal.error ? (
              <div className="full-card-modal__error">{fullModal.error}</div>
            ) : fullModal.kind === 'event' && modalEventView ? (
              <div className="full-card-modal__body">
                <h2 className="full-card-modal__title">{modalEventView.title}</h2>
                {modalEventView.meta && (
                  <p className="full-card-modal__meta">{modalEventView.meta}</p>
                )}

                {modalEventView.description && (
                  <div className="full-card-section">
                    <h3>О мероприятии</h3>
                    <p>{modalEventView.description}</p>
                  </div>
                )}

                {modalEventView.mapObject && (
                  <div className="full-card-section">
                    <h3>Площадка проведения</h3>
                    <p>
                      <strong>{modalEventView.mapObject.name}</strong>
                      {modalEventView.mapObject.address
                        ? ` — ${modalEventView.mapObject.address}`
                        : ''}
                    </p>
                  </div>
                )}

                <div className="full-card-modal__actions">
                  {(modalEventView.yandexMapsUrl ||
                    (modalEventView.lng !== null && modalEventView.lat !== null)) && (
                    <button
                      type="button"
                      className="action-btn action-btn--dark"
                      onClick={() =>
                        handleOpenRoute({
                          yandexMapsUrl: modalEventView.yandexMapsUrl,
                          coords:
                            modalEventView.lng !== null && modalEventView.lat !== null
                              ? [modalEventView.lng, modalEventView.lat]
                              : null,
                        })
                      }
                    >
                      Открыть на Яндекс.Картах
                    </button>
                  )}
                  {modalEventView.ticketsUrl && (
                    <a
                      href={modalEventView.ticketsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="action-btn action-btn--blue"
                    >
                      Билеты
                    </a>
                  )}
                  <button
                    type="button"
                    className="action-btn action-btn--outline"
                    onClick={() => handleShare(modalEventView.title)}
                  >
                    {shareFeedback || 'Поделиться'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="full-card-modal__body">
                {modalImages.length > 0 && (
                  <div className="full-card-gallery">
                    {modalImages.map((img) => (
                      <img
                        key={img.id}
                        src={img.url}
                        alt={modalObjectInfo?.name || 'Фото объекта'}
                        className="full-card-gallery__img"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    ))}
                  </div>
                )}

                <h2 className="full-card-modal__title">
                  {modalObjectInfo?.name || 'Объект карты'}
                </h2>

                {modalObjectInfo?.address && (
                  <p className="full-card-modal__meta">{modalObjectInfo.address}</p>
                )}

                {modalObjectInfo?.description && (
                  <div className="full-card-section">
                    <h3>Описание</h3>
                    <p>{modalObjectInfo.description}</p>
                  </div>
                )}

                {modalObjectInfo?.historyNote && (
                  <div className="full-card-section full-card-section--history">
                    <h3>Историческая справка</h3>
                    <p>{modalObjectInfo.historyNote}</p>
                  </div>
                )}

                {modalWorkingHours.length > 0 && (
                  <div className="full-card-section">
                    <h3>Режим работы</h3>
                    <ul className="full-card-hours">
                      {modalWorkingHours.map((line, idx) => (
                        <li key={idx}>{line}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {modalEvents.length > 0 && (
                  <div className="full-card-section">
                    <h3>Мероприятия на этой площадке ({modalEvents.length})</h3>
                    <div className="full-card-sublist">
                      {modalEvents.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          className="full-card-subitem full-card-subitem--clickable"
                          onClick={() => {
                            handleCloseFullModal();
                            handleEventSelect(ev);
                          }}
                        >
                          <strong>{ev.title}</strong>
                          {ev.shortDescription && <span>{ev.shortDescription}</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="full-card-section">
                  <h3>Комментарии {modalComments.length > 0 ? `(${modalComments.length})` : ''}</h3>
                  {modalComments.length === 0 ? (
                    <p className="full-card-muted">Пока нет комментариев.</p>
                  ) : (
                    <div className="full-card-sublist">
                      {modalComments.map((c) => (
                        <div key={c.id} className="full-card-subitem">
                          <div className="full-card-comment-head">
                            <strong>{c.author}</strong>
                            <span>
                              {c.rating ? `★ ${c.rating} · ` : ''}
                              {formatCommentDate(c.createdAt)}
                            </span>
                          </div>
                          {c.text && <p>{c.text}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="full-card-modal__actions">
                  {(modalObjectInfo?.yandexMapsUrl || getPlaceCoords(fullModal.target)) && (
                    <button
                      type="button"
                      className="action-btn action-btn--dark"
                      onClick={() =>
                        handleOpenRoute({
                          yandexMapsUrl: modalObjectInfo?.yandexMapsUrl,
                          coords: getPlaceCoords(fullModal.target),
                        })
                      }
                    >
                      Открыть на Яндекс.Картах
                    </button>
                  )}
                  <button
                    type="button"
                    className="action-btn action-btn--outline"
                    onClick={() => {
                      const favKey = getPlaceKey(fullModal.target);
                      if (favKey) toggleFavorite(favKey);
                    }}
                  >
                    {isFavorite(getPlaceKey(fullModal.target))
                      ? '★ В избранном'
                      : '☆ В избранное'}
                  </button>
                  <button
                    type="button"
                    className="action-btn action-btn--outline"
                    onClick={() => handleShare(modalObjectInfo?.name)}
                  >
                    {shareFeedback || 'Поделиться'}
                  </button>
                </div>
              </div>
            )}
          </article>
        </div>
      )}

      <footer className="site-footer">
        <strong>Обнинск ближе</strong>
        <span>Независимый городской гид</span>
      </footer>
    </div>
  );
}