import { useEffect, useRef, useState } from 'react';
import fallbackPlacesData from './places.json';
import eventsData from './events.json';
import obninskBorder from './obninsk_border.json';
import EventsView from './components/EventsView';
import CalendarView from './components/CalendarView';
import { useFavorites } from './hooks/useFavorites';
import { formatDateRu } from './utils/dates';
import './App.css';

const maplibregl = window.maplibregl;
const API_URL = import.meta.env.VITE_API_URL || '';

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

export default function App() {
  const mapContainer = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef({});
  const eventPopupRef = useRef(null);

  const [showDefaultMapIcons, setShowDefaultMapIcons] = useState(false);
  const [view, setView] = useState('map');
  const [places, setPlaces] = useState([]);
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [feedOnlyFav, setFeedOnlyFav] = useState(false);

  const { toggleFavorite, isFavorite } = useFavorites();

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

      // Кастомизация подложки: POI, здания и серые пунктирные админграницы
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
        // Убираем серый пунктир старых административных границ из подложки
        if (layer.id.includes('boundary') || layer.id.includes('admin')) {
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
      if (eventPopupRef.current) eventPopupRef.current.remove();
      eventPopupRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Перелёт к месту, выбранному из ленты
  useEffect(() => {
    if (!selectedPlace) return;
    const map = mapRef.current;
    if (!map) return;

    const key = selectedPlace.id ?? selectedPlace.title;
    const marker = markersRef.current[key];
    if (!marker) return;

    Object.entries(markersRef.current).forEach(([k, m]) => {
      if (k === key) return;
      const popup = m.getPopup();
      if (popup && popup.isOpen()) m.togglePopup();
    });

    map.flyTo({ center: marker.getLngLat(), zoom: 15, duration: 900 });

    const popup = marker.getPopup();
    if (popup && !popup.isOpen()) marker.togglePopup();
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

  const handlePlaceSelect = (place) => {
    setView('map');
    setSelectedPlace({ ...place });
  };

  // Клик по мероприятию: перелёт к площадке и попап с датой/временем
  const handleEventSelect = (event) => {
    setView('map');
    const map = mapRef.current;
    if (!map) return;

    const lng = Number(event.location?.lng ?? event.lng);
    const lat = Number(event.location?.lat ?? event.lat);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;

    map.flyTo({ center: [lng, lat], zoom: 15, duration: 900 });

    if (eventPopupRef.current) {
      eventPopupRef.current.remove();
      eventPopupRef.current = null;
    }

    eventPopupRef.current = new maplibregl.Popup({ offset: 25 })
      .setLngLat([lng, lat])
      .setHTML(
        `<div style="font-family: sans-serif; padding: 4px; max-width: 220px;">
          <h3 style="margin: 0 0 6px 0; font-size: 15px;">${event.title}</h3>
          <p style="margin: 0; font-size: 13px; color: #555;">
            ${formatDateRu(event.date)}, ${event.time} · ${event.place}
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

          {feedPlaces.length === 0 ? (
            <p className="feed-empty">
              {feedOnlyFav ? 'В избранном пока пусто — нажмите ★ на карточке' : 'Пока нет мест для показа'}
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
                    onClick={(e) => { e.stopPropagation(); toggleFavorite(place.id ?? place.title); }}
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