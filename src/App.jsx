import { useCallback, useEffect, useRef, useState } from 'react';
import fallbackPlacesData from './places.json';
import eventsData from './events.json';
import obninskBorder from './obninsk_border.json';
import EventsView from './components/EventsView';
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
  [36.6652, 55.1566]
];

const OBNINSK_MAX_BOUNDS = [
  [36.3200, 55.0100],
  [36.8800, 55.1950]
];

const OUTER_BOX = [
  [35.0, 56.0],
  [38.0, 56.0],
  [38.0, 54.0],
  [35.0, 54.0],
  [35.0, 56.0]
];

const VIEWS = [
  { id: 'map', label: 'Карта' },
  { id: 'feed', label: 'Лента' },
  { id: 'events', label: 'Афиша' },
  { id: 'calendar', label: 'Календарь' },
];

const MOVE_DEBOUNCE_MS = 350;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getPlaceKey(place) {
  return String(place.id ?? place.title);
}

function buildPlacePopupHtml(place, { preview = null, isLoading = false } = {}) {
  const title = escapeHtml(preview?.title || place.title || 'Без названия');
  const description = escapeHtml(preview?.description || place.description || '');
  const address = escapeHtml(preview?.address || '');
  const imageUrl = preview?.imageUrl || place.imageUrl || '';
  const rating = preview?.rating;

  const imageBlock = imageUrl
    ? `<img
        src="${escapeHtml(imageUrl)}"
        alt="${title}"
        style="width: 100%; max-height: 110px; object-fit: cover; border-radius: 6px; margin-bottom: 6px; display: block;"
      />`
    : '';

  const metaParts = [];
  if (address) metaParts.push(address);
  if (rating !== null && rating !== undefined) metaParts.push(`★ ${escapeHtml(rating)}`);
  const metaBlock = metaParts.length
    ? `<p style="margin: 0 0 6px 0; font-size: 12px; color: #777;">${metaParts.join(' · ')}</p>`
    : '';

  const descBlock = description
    ? `<p style="margin: 0; font-size: 13px; color: #555; line-height: 1.4;">${description}</p>`
    : '';

  const loadingBlock = isLoading
    ? `<p style="margin: 6px 0 0 0; font-size: 11px; color: #888;">Загрузка превью...</p>`
    : '';

  return `
    <div style="font-family: sans-serif; padding: 4px; max-width: 240px;">
      ${imageBlock}
      <h3 style="margin: 0 0 4px 0; font-size: 15px; color: #1a1a1a;">${title}</h3>
      ${metaBlock}
      ${descBlock}
      ${loadingBlock}
    </div>
  `;
}

export default function App() {
  const mapContainer = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef({});
  const eventPopupRef = useRef(null);
  const objectsAbortRef = useRef(null);
  const previewAbortRef = useRef(null);
  const usingFallbackRef = useRef(false);

  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [isLoadingPlaces, setIsLoadingPlaces] = useState(false);
  const [showDefaultMapIcons, setShowDefaultMapIcons] = useState(false);
  const [view, setView] = useState('map');
  const [places, setPlaces] = useState([]);
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [feedOnlyFav, setFeedOnlyFav] = useState(false);

  const { toggleFavorite, isFavorite } = useFavorites();

  // Закрываем все открытые попапы (опционально оставляя один по ключу)
  const closeOtherPopups = useCallback((exceptKey = null) => {
    if (eventPopupRef.current) {
      eventPopupRef.current.remove();
      eventPopupRef.current = null;
    }

    Object.entries(markersRef.current).forEach(([key, marker]) => {
      if (key === exceptKey) return;
      const popup = marker.getPopup();
      if (popup && popup.isOpen()) marker.togglePopup();
    });
  }, []);

  // Загрузка превью при открытии попапа маркера
  const loadPlacePreview = useCallback(async (place, popup) => {
    if (usingFallbackRef.current || place.id === undefined || place.id === null) {
      return;
    }

    previewAbortRef.current?.abort();
    const controller = new AbortController();
    previewAbortRef.current = controller;

    popup.setHTML(buildPlacePopupHtml(place, { isLoading: true }));

    try {
      const preview = await getMapObjectPreview(place.id, {
        signal: controller.signal,
      });

      if (controller.signal.aborted || !popup.isOpen()) return;
      popup.setHTML(buildPlacePopupHtml(place, { preview }));
    } catch (err) {
      if (isAbortError(err)) return;
      console.error(`Не удалось загрузить превью объекта ${place.id}:`, err);
      if (popup.isOpen()) {
        popup.setHTML(buildPlacePopupHtml(place));
      }
    }
  }, []);

  // 1. Инициализация карты, слоёв и загрузка объектов по текущим границам
  useEffect(() => {
    if (!mapContainer.current || !maplibregl) return;

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: OBNINSK_CENTER,
      bounds: CITY_FIT_BOUNDS,
      fitBoundsOptions: {
        padding: { top: 45, bottom: 45, left: 45, right: 45 }
      },
      minZoom: 9.5,
      maxZoom: 18,
      maxBounds: OBNINSK_MAX_BOUNDS
    });

    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), 'top-right');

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
        setPlaces(list);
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
        padding: { top: 45, bottom: 45, left: 45, right: 45 },
        duration: 0
      });

      // Кастомизация подложки: POI, здания и старые пунктирные админграницы
      const layers = map.getStyle().layers || [];
      layers.forEach((layer) => {
        if (layer.id.includes('poi')) {
          map.setLayoutProperty(
            layer.id,
            'visibility',
            showDefaultMapIcons ? 'visible' : 'none'
          );
        }
        if (layer.id.includes('building')) {
          try {
            map.setPaintProperty(layer.id, 'fill-color', '#dcdde1');
          } catch (e) {}
        }
        if (
          layer.id.includes('boundary') ||
          layer.id.includes('admin') ||
          layer['source-layer'] === 'boundary'
        ) {
          map.setLayoutProperty(layer.id, 'visibility', 'none');
        }
      });

      map.addSource('obninsk-mask-source', {
        type: 'geojson',
        data: {
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [OUTER_BOX, obninskBorder]
          }
        }
      });

      map.addSource('obninsk-city-source', {
        type: 'geojson',
        data: {
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [obninskBorder]
          }
        }
      });

      map.addLayer({
        id: 'obninsk-mask-layer',
        type: 'fill',
        source: 'obninsk-mask-source',
        paint: {
          'fill-color': '#10121A',
          'fill-opacity': 0.6
        }
      });

      map.addLayer({
        id: 'obninsk-city-fill',
        type: 'fill',
        source: 'obninsk-city-source',
        paint: {
          'fill-color': '#5B4DFF',
          'fill-opacity': 0.05
        }
      });

      map.addLayer({
        id: 'obninsk-border-glow',
        type: 'line',
        source: 'obninsk-city-source',
        paint: {
          'line-color': '#5B4DFF',
          'line-width': 8,
          'line-opacity': 0.2,
          'line-blur': 4
        }
      });

      map.addLayer({
        id: 'obninsk-border-line',
        type: 'line',
        source: 'obninsk-city-source',
        paint: {
          'line-color': '#6C5CE7',
          'line-width': 2.0
        }
      });

      setIsMapLoaded(true);
      loadObjects(map.getBounds());
      map.on('moveend', handleMapMoveEnd);
    });

    return () => {
      clearTimeout(moveDebounceTimer);
      map.off('moveend', handleMapMoveEnd);
      objectsAbortRef.current?.abort();
      previewAbortRef.current?.abort();
      Object.values(markersRef.current).forEach((m) => m.remove());
      markersRef.current = {};
      if (eventPopupRef.current) eventPopupRef.current.remove();
      eventPopupRef.current = null;
      map.remove();
      mapRef.current = null;
      setIsMapLoaded(false);
    };
  }, []);

  // 2. Точечная синхронизация маркеров на карте при обновлении places
  useEffect(() => {
    const map = mapRef.current;
    if (!isMapLoaded || !map) return;

    const validPlaces = Array.isArray(places)
      ? places.filter((place) => {
          if (place.visible === false) return false;
          const lng = Number(place.lng ?? place.longitude ?? place.lon);
          const lat = Number(place.lat ?? place.latitude);
          return Number.isFinite(lng) && Number.isFinite(lat);
        })
      : [];

    const nextKeys = new Set(validPlaces.map(getPlaceKey));

    // Удаляем только маркеры, которых нет в новом ответе
    Object.entries(markersRef.current).forEach(([key, marker]) => {
      if (!nextKeys.has(key)) {
        marker.remove();
        delete markersRef.current[key];
      }
    });

    // Добавляем только новые, уже стоящие не пересоздаём
    validPlaces.forEach((place) => {
      const key = getPlaceKey(place);
      if (markersRef.current[key]) return;

      const lng = Number(place.lng ?? place.longitude ?? place.lon);
      const lat = Number(place.lat ?? place.latitude);

      const popup = new maplibregl.Popup({ offset: 25 }).setHTML(
        buildPlacePopupHtml(place)
      );

      popup.on('open', () => {
        closeOtherPopups(key);
        loadPlacePreview(place, popup);
      });

      const marker = new maplibregl.Marker({ color: place.color || '#5B4DFF' })
        .setLngLat([lng, lat])
        .setPopup(popup)
        .addTo(map);

      markersRef.current[key] = marker;
    });
  }, [places, isMapLoaded, closeOtherPopups, loadPlacePreview]);

  // 3. Перелёт к месту, выбранному из «Ленты»
  useEffect(() => {
    if (!selectedPlace) return;
    const map = mapRef.current;
    if (!map) return;

    const key = getPlaceKey(selectedPlace);
    const marker = markersRef.current[key];
    if (!marker) return;

    closeOtherPopups(key);
    map.flyTo({ center: marker.getLngLat(), zoom: 15, duration: 900 });

    const popup = marker.getPopup();
    if (popup && !popup.isOpen()) {
      marker.togglePopup();
    }
  }, [selectedPlace, closeOtherPopups]);

  const toggleMapPoi = (checked) => {
    setShowDefaultMapIcons(checked);
    const map = mapRef.current;
    if (!map) return;

    (map.getStyle().layers || []).forEach((layer) => {
      if (layer.id.includes('poi')) {
        map.setLayoutProperty(layer.id, 'visibility', checked ? 'visible' : 'none');
      }
    });
  };

  const handlePlaceSelect = (place) => {
    setView('map');
    setSelectedPlace({ ...place });
  };

  const handleEventSelect = (event) => {
    setView('map');
    const map = mapRef.current;
    if (!map) return;

    const lng = Number(event.location?.lng ?? event.lng);
    const lat = Number(event.location?.lat ?? event.lat);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;

    closeOtherPopups();
    map.flyTo({ center: [lng, lat], zoom: 15, duration: 900 });

    eventPopupRef.current = new maplibregl.Popup({ offset: 25 })
      .setLngLat([lng, lat])
      .setHTML(
        `<div style="font-family: sans-serif; padding: 4px; max-width: 220px;">
          <h3 style="margin: 0 0 6px 0; font-size: 15px;">${escapeHtml(event.title)}</h3>
          <p style="margin: 0; font-size: 13px; color: #555;">
            ${escapeHtml(formatDateRu(event.date))}, ${escapeHtml(event.time)} · ${escapeHtml(event.place)}
          </p>
        </div>`
      )
      .addTo(map);
  };

  const feedPlaces = places
    .filter((p) => p.visible !== false)
    .filter((p) => (feedOnlyFav ? isFavorite(p.id ?? p.title) : true));

  return (
    <div className="app-container">
      <header className="header">
        <h1>Обнинск (MVP)</h1>

        <div className="view-switcher">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              className={view === v.id ? 'active' : ''}
              onClick={() => setView(v.id)}
            >
              {v.label}
            </button>
          ))}
        </div>

        {view === 'map' && (
          <div className="controls">
            <label>
              <input
                type="checkbox"
                checked={showDefaultMapIcons}
                onChange={(e) => toggleMapPoi(e.target.checked)}
              />
              Значки магазинов/кафе на подложке
            </label>
          </div>
        )}
      </header>

      <div ref={mapContainer} className="map-container" />

      {view === 'feed' && (
        <div className="feed">
          <div className="chip-row">
            <button
              type="button"
              className={`filter-chip ${!feedOnlyFav ? 'active' : ''}`}
              onClick={() => setFeedOnlyFav(false)}
            >
              Все места
            </button>
            <button
              type="button"
              className={`filter-chip ${feedOnlyFav ? 'active' : ''}`}
              onClick={() => setFeedOnlyFav(true)}
            >
              ★ Избранное
            </button>
          </div>

          {isLoadingPlaces && feedPlaces.length === 0 ? (
            <p className="feed-empty">Загружаем места...</p>
          ) : feedPlaces.length === 0 ? (
            <p className="feed-empty">
              {feedOnlyFav
                ? 'В избранном пока пусто — нажмите ★ на карточке'
                : 'Пока нет мест для показа'}
            </p>
          ) : (
            feedPlaces.map((place) => (
              <article
                key={place.id ?? place.title}
                className="place-card"
                onClick={() => handlePlaceSelect(place)}
              >
                <div className="place-card__head">
                  <h3>
                    <span
                      className="place-card__dot"
                      style={{ background: place.color || '#5B4DFF' }}
                    />
                    {place.title}
                  </h3>
                  <button
                    type="button"
                    className={`star-btn ${isFavorite(place.id ?? place.title) ? 'star-btn--active' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(place.id ?? place.title);
                    }}
                    title="В избранное"
                  >
                    ★
                  </button>
                </div>
                <p>{place.description}</p>
              </article>
            ))
          )}
        </div>
      )}

      {view === 'events' && (
        <EventsView
          events={eventsData}
          isFavorite={isFavorite}
          onToggleFavorite={toggleFavorite}
          onSelectEvent={handleEventSelect}
        />
      )}

      {view === 'calendar' && (
        <CalendarView events={eventsData} onSelectEvent={handleEventSelect} />
      )}
    </div>
  );
}