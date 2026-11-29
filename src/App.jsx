import { useEffect, useRef, useState } from 'react';
import fallbackPlacesData from './places.json';
import obninskBorder from './obninsk_border.json';
import './App.css';

// Берем движок MapLibre из глобального объекта window (подключен в index.html)
const maplibregl = window.maplibregl;

// При проксировании через Vite оставляем пустую строку, чтобы запрос шёл на /api/places того же домена
const API_URL = import.meta.env.VITE_API_URL || '';

// 1. Центр Обнинска: [Долгота (Lng), Широта (Lat)]
const OBNINSK_CENTER = [36.6010, 55.1040];

// 2. Точный прямоугольник самой границы города (для автозума при старте)
const CITY_FIT_BOUNDS = [
  [36.5371, 55.0518], // Юго-западная крайняя точка контура
  [36.6652, 55.1566]  // Северо-восточная крайняя точка контура
];

// 3. Свободные рамки фиксации камеры (с запасом по ширине под экран ноутбука 16:9)
const OBNINSK_MAX_BOUNDS = [
  [36.3200, 55.0100], // Юго-западный упор камеры [Lng, Lat]
  [36.8800, 55.1950]  // Северо-восточный упор камеры [Lng, Lat]
];

// 4. Внешний прямоугольник для затеняющей маски вокруг города
const OUTER_BOX = [
  [35.0, 56.0],
  [38.0, 56.0],
  [38.0, 54.0],
  [35.0, 54.0],
  [35.0, 56.0]
];

export default function App() {
  const mapContainer = useRef(null);
  const mapRef = useRef(null);
  // Теперь это объект { key: marker }, чтобы находить маркер по id места
  const markersRef = useRef({});

  const [showDefaultMapIcons, setShowDefaultMapIcons] = useState(false);
  const [view, setView] = useState('map');          // 'map' | 'feed' — текущий режим
  const [places, setPlaces] = useState([]);         // список мест для ленты
  const [selectedPlace, setSelectedPlace] = useState(null); // место, выбранное из ленты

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

    const renderMarkers = (placesList) => {
      Object.values(markersRef.current).forEach((m) => m.remove());
      markersRef.current = {};

      if (!Array.isArray(placesList)) return;

      placesList.forEach((place) => {
        if (!place.visible) return;

        const lng = Number(place.lng ?? place.longitude);
        const lat = Number(place.lat ?? place.latitude);
        if (Number.isNaN(lng) || Number.isNaN(lat)) return;

        const marker = new maplibregl.Marker({ color: place.color || '#5B4DFF' })
          .setLngLat([lng, lat])
          .setPopup(
            new maplibregl.Popup({ offset: 25 }).setHTML(
              `<div style="font-family: sans-serif; padding: 4px;">
                <h3 style="margin: 0 0 6px 0; font-size: 15px;">${place.title || ''}</h3>
                <p style="margin: 0; font-size: 13px; color: #555;">${place.description || ''}</p>
              </div>`
            )
          )
          .addTo(map);

        // Ключ должен совпадать с key карточки в ленте
        const key = place.id ?? place.title;
        markersRef.current[key] = marker;
      });
    };

    map.on('load', async () => {
      map.resize();

      map.fitBounds(CITY_FIT_BOUNDS, {
        padding: { top: 45, bottom: 45, left: 45, right: 45 },
        duration: 0
      });

      // 1. Скрываем чужие значки (POI) и перекрашиваем дома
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
      });

      // 2. GeoJSON-источник для маски (внешний мир минус контур из obninsk_border.json)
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

      // 3. GeoJSON-источник для самого контура и территории Обнинска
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

      // Слой А: Полупрозрачная темная маска снаружи города
      map.addLayer({
        id: 'obninsk-mask-layer',
        type: 'fill',
        source: 'obninsk-mask-source',
        paint: {
          'fill-color': '#10121A',
          'fill-opacity': 0.6
        }
      });

      // Слой Б: Легкая заливка внутри территории Обнинска
      map.addLayer({
        id: 'obninsk-city-fill',
        type: 'fill',
        source: 'obninsk-city-source',
        paint: {
          'fill-color': '#5B4DFF',
          'fill-opacity': 0.05
        }
      });

      // Слой В: Внешний мягкий ореол границы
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

      // Слой Г: Четкая линия административной границы
      map.addLayer({
        id: 'obninsk-border-line',
        type: 'line',
        source: 'obninsk-city-source',
        paint: {
          'line-color': '#6C5CE7',
          'line-width': 2.0
        }
      });

      // 4. Загружаем точки с бэкенда (/api/places); при ошибке используем fallbackPlacesData
      try {
        const res = await fetch(`${API_URL}/api/places`, {
          headers: {
            'ngrok-skip-browser-warning': 'true'
          }
        });
        if (!res.ok) {
          throw new Error(`Ошибка ответа сервера: ${res.status}`);
        }
        const placesFromApi = await res.json();
        const list = Array.isArray(placesFromApi) ? placesFromApi : fallbackPlacesData;
        setPlaces(list);
        renderMarkers(list);
      } catch (err) {
        console.error('Не удалось загрузить точки с бэкенда, используем локальный JSON:', err);
        setPlaces(fallbackPlacesData);
        renderMarkers(fallbackPlacesData);
      }
    });

    return () => {
      Object.values(markersRef.current).forEach((m) => m.remove());
      markersRef.current = {};
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Переход на карту и фокус на месте, выбранном из ленты
  useEffect(() => {
    if (!selectedPlace) return;
    const map = mapRef.current;
    if (!map) return;

    const key = selectedPlace.id ?? selectedPlace.title;
    const marker = markersRef.current[key];
    if (!marker) return;

    // Закрываем попапы всех остальных маркеров
    Object.entries(markersRef.current).forEach(([k, m]) => {
      if (k === key) return;
      const popup = m.getPopup();
      if (popup && popup.isOpen()) m.togglePopup();
    });

    // Плавно перелетаем к пину
    map.flyTo({
      center: marker.getLngLat(),
      zoom: 15,
      duration: 900,
    });

    // Открываем попап выбранного маркера (если ещё не открыт)
    const popup = marker.getPopup();
    if (popup && !popup.isOpen()) {
      marker.togglePopup();
    }
  }, [selectedPlace]);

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

  // Клик по карточке в ленте: переключаемся на карту и запоминаем место
  const handlePlaceSelect = (place) => {
    setView('map');
    // Создаём новый объект, чтобы эффект срабатывал даже при повторном клике на ту же карточку
    setSelectedPlace({ ...place });
  };

  // Места, которые показываем в ленте (скрытые visible: false не выводим)
  const visiblePlaces = places.filter((p) => p.visible !== false);

  return (
    <div className="app-container">
      <header className="header">
        <h1>Обнинск (MVP)</h1>

        <div className="view-switcher">
          <button
            type="button"
            className={view === 'map' ? 'active' : ''}
            onClick={() => setView('map')}
          >
            Карта
          </button>
          <button
            type="button"
            className={view === 'feed' ? 'active' : ''}
            onClick={() => setView('feed')}
          >
            Лента
          </button>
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
          {visiblePlaces.length === 0 ? (
            <p className="feed-empty">Пока нет мест для показа</p>
          ) : (
            visiblePlaces.map((place) => (
              <article
                key={place.id ?? place.title}
                className="place-card"
                onClick={() => handlePlaceSelect(place)}
              >
                <h3>
                  <span
                    className="place-card__dot"
                    style={{ background: place.color || '#5B4DFF' }}
                  />
                  {place.title}
                </h3>
                <p>{place.description}</p>
              </article>
            ))
          )}
        </div>
      )}
    </div>
  );
}