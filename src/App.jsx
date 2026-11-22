import { useEffect, useRef, useState } from 'react';
import fallbackPlacesData from './places.json';
import obninskBorder from './obninsk_border.json';
import './App.css';

// Берем движок MapLibre из глобального объекта window (подключен в index.html)[cite: 3]
const maplibregl = window.maplibregl;

// Адрес бэкенда берётся из .env (VITE_API_URL), по умолчанию — локальный порт 8000
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

// 1. Центр Обнинска: [Долгота (Lng), Широта (Lat)][cite: 3]
const OBNINSK_CENTER = [36.6010, 55.1040];

// 2. Точный прямоугольник самой границы города (для автозума при старте)[cite: 3]
const CITY_FIT_BOUNDS = [
  [36.5371, 55.0518], // Юго-западная крайняя точка контура[cite: 3]
  [36.6652, 55.1566]  // Северо-восточная крайняя точка контура[cite: 3]
];

// 3. Свободные рамки фиксации камеры (с запасом по ширине под экран ноутбука 16:9)[cite: 3]
const OBNINSK_MAX_BOUNDS = [
  [36.3200, 55.0100], // Юго-западный упор камеры [Lng, Lat][cite: 3]
  [36.8800, 55.1950]  // Северо-восточный упор камеры [Lng, Lat][cite: 3]
];

// 4. Внешний прямоугольник для затеняющей маски вокруг города[cite: 3]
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
  const markersRef = useRef([]);

  const [showDefaultMapIcons, setShowDefaultMapIcons] = useState(false);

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
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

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

        markersRef.current.push(marker);
      });
    };

    map.on('load', async () => {
      map.resize();

      map.fitBounds(CITY_FIT_BOUNDS, {
        padding: { top: 45, bottom: 45, left: 45, right: 45 },
        duration: 0
      });

      // 1. Скрываем чужие значки (POI) и перекрашиваем дома[cite: 3]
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

      // 2. GeoJSON-источник для маски (внешний мир минус контур из obninsk_border.json)[cite: 3]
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

      // 3. GeoJSON-источник для самого контура и территории Обнинска[cite: 3]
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

      // Слой А: Полупрозрачная темная маска снаружи города[cite: 3]
      map.addLayer({
        id: 'obninsk-mask-layer',
        type: 'fill',
        source: 'obninsk-mask-source',
        paint: {
          'fill-color': '#10121A',
          'fill-opacity': 0.6
        }
      });

      // Слой Б: Легкая заливка внутри территории Обнинска[cite: 3]
      map.addLayer({
        id: 'obninsk-city-fill',
        type: 'fill',
        source: 'obninsk-city-source',
        paint: {
          'fill-color': '#5B4DFF',
          'fill-opacity': 0.05
        }
      });

      // Слой В: Внешний мягкий ореол границы[cite: 3]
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

      // Слой Г: Четкая линия административной границы[cite: 3]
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
        const res = await fetch(`${API_URL}/api/places`);
        if (!res.ok) {
          throw new Error(`Ошибка ответа сервера: ${res.status}`);
        }
        const placesFromApi = await res.json();
        renderMarkers(Array.isArray(placesFromApi) ? placesFromApi : fallbackPlacesData);
      } catch (err) {
        console.error('Не удалось загрузить точки с бэкенда, используем локальный JSON:', err);
        renderMarkers(fallbackPlacesData);
      }
    });

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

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

  return (
    <div className="app-container">
      <header className="header">
        <h1>Обнинск (MVP)</h1>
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
      </header>
      <div ref={mapContainer} className="map-container" />
    </div>
  );
}