import { useEffect, useRef, useState } from 'react';
import placesData from './places.json';
import './App.css';

// Берем готовый движок напрямую из окна браузера (никаких ошибок Vite и Worker!)
const maplibregl = window.maplibregl;

// Координаты центра Обнинска [Долгота, Широта]
const OBNINSK_CENTER = [36.6122, 55.0969];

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
      zoom: 13,
      minZoom: 11
    });

    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), 'top-right');

    map.on('load', () => {
      map.resize();

      // 1. Управление слоями векторной карты
      const layers = map.getStyle().layers || [];
      layers.forEach((layer) => {
        // Скрываем стандартные значки магазинов/кафе на векторной подложке
        if (layer.id.includes('poi')) {
          map.setLayoutProperty(layer.id, 'visibility', showDefaultMapIcons ? 'visible' : 'none');
        }
        // Пример изменения цвета зданий на векторной карте
        if (layer.id.includes('building')) {
          try {
            map.setPaintProperty(layer.id, 'fill-color', '#dcdde1');
          } catch (e) {}
        }
      });

      // 2. Вывод наших маркеров из src/places.json
      placesData.forEach((place) => {
        if (!place.visible) return;

        const marker = new maplibregl.Marker({ color: place.color || '#5B4DFF' })
          .setLngLat([place.lng, place.lat])
          .setPopup(
            new maplibregl.Popup({ offset: 25 }).setHTML(
              `<div style="font-family: sans-serif; padding: 4px;">
                <h3 style="margin: 0 0 6px 0; font-size: 15px;">${place.title}</h3>
                <p style="margin: 0; font-size: 13px; color: #555;">${place.description}</p>
              </div>`
            )
          )
          .addTo(map);

        markersRef.current.push(marker);
      });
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