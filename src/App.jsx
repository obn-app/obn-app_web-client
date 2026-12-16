import { useEffect, useRef, useState } from 'react';
import fallbackPlacesData from './places.json';
import eventsData from './events.json';
import obninskBorder from './obninsk_border.json';
import EventsView from './components/EventsView';
import CalendarView from './components/CalendarView';
import { useFavorites } from './hooks/useFavorites';
import { formatDateRu } from './utils/dates';
import './App.css';
import './guide.css';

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
  { id: 'feed', label: 'Места' },
  { id: 'events', label: 'Лента' },
  { id: 'calendar', label: 'Календарь' },
];

export default function App() {
  const mapContainer = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef({});
  const eventPopupRef = useRef(null);

  const [showNames, setShowNames] = useState(false);
  const [view, setView] = useState('events');
  const [places, setPlaces] = useState(fallbackPlacesData);
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [feedOnlyFav, setFeedOnlyFav] = useState(false);

  const [mapGroup, setMapGroup] = useState('Все');
  const [detail, setDetail] = useState(null);
  const interests = { 'Спорт': ['спорт','sport'], 'Хобби': ['игры','мастер-класс','hobby'], 'С детьми': ['дети','family'], 'Культура': ['история','музыка','театр','museum','science','выставка'] };
  const mapItems = [...places.filter(p => p.visible !== false), ...eventsData];
  const visiblePlaces = mapItems.filter(p => mapGroup === 'Все' || [p.category, ...(p.tags || [])].some(tag => interests[mapGroup]?.includes(tag)));
  const currentPlace = detail || visiblePlaces[0];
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
        if (place.visible === false) return;

        const lng = Number(place.lng ?? place.longitude);
        const lat = Number(place.lat ?? place.latitude);
        if (Number.isNaN(lng) || Number.isNaN(lat)) return;

        const marker = new maplibregl.Marker({ color: place.color || '#0067AC' })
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

        const name = document.createElement('span');
        name.className = 'marker-name';
        name.textContent = place.title;
        marker.getElement().append(name);
        marker.getElement().addEventListener('click', () => setDetail(place));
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
            'none'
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
          'fill-color': '#0067AC',
          'fill-opacity': 0.05
        }
      });

      map.addLayer({
        id: 'obninsk-border-glow',
        type: 'line',
        source: 'obninsk-city-source',
        paint: {
          'line-color': '#0067AC',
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
          'line-color': '#68B1E3',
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

  useEffect(() => {
    if (view === 'map') mapRef.current?.resize();
    for (const place of places) {
      const marker = markersRef.current[place.id ?? place.title];
      if (marker) marker.getElement().hidden = mapGroup !== 'Все' && !interests[mapGroup]?.includes(place.category);
    }
  }, [view, mapGroup, places]);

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

  const handlePlaceSelect = (place) => {
    setDetail(place);
    setMapGroup('Все');
    setView('map');
    setSelectedPlace({ ...place });
  };

  // Клик по мероприятию: перелёт к площадке и попап с датой/временем
  const handleEventSelect = (event) => {
    setDetail(event);
    setMapGroup('Все');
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
      <header className="guide-header">
        <button className="brand" onClick={() => setView('events')}>Обнинск ближе</button>
        <nav aria-label="Разделы">{['events','map'].map(id => <button key={id} aria-pressed={view === id} onClick={() => setView(id)}>{VIEWS.find(v => v.id === id).label}</button>)}</nav><button className="calendar-link" aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>Календарь</button>
      </header>
      <main>
        <h1>{{ events: 'Куда сходить в Обнинске', map: 'Места на карте Обнинска', feed: 'Места Обнинска', calendar: 'Календарь событий' }[view]}</h1>
        <p className="intro">{view === 'map' ? 'Найди место для занятия или посмотри, где проходит событие.' : 'Планы на вечер, выходные и свободный час.'}</p>
        <section hidden={view !== 'map'}>
          <div className="chip-row">{['Все', ...Object.keys(interests)].map(group =>
            <button key={group} aria-pressed={mapGroup === group} onClick={() => {setMapGroup(group); setDetail(null);}}>{group}</button>)}</div>
          <div className="map-layout"><div className={showNames ? "map-container show-names" : "map-container"} ref={mapContainer}/>
            <div className="map-column"><aside className="map-detail"><strong className="place-label">{currentPlace?.tags?.[0] || 'Место'}</strong><h2>{currentPlace?.title || 'Пока нет мест'}</h2>
            <p>{currentPlace?.description}</p>{currentPlace?.place && <p>{currentPlace.place} · {formatDateRu(currentPlace.date)} · {currentPlace.time}</p>}
            {currentPlace && <button onClick={() => toggleFavorite(currentPlace.id)}>{isFavorite(currentPlace.id) ? 'В избранном' : 'В избранное'}</button>}
            {visiblePlaces.length > 1 && <label className="point-picker">Места и события
              <select value={visiblePlaces.some(p => p.id === currentPlace?.id) ? String(currentPlace.id) : ''} onChange={e => {
                const point = visiblePlaces.find(p => String(p.id) === e.target.value);
                if (point?.date) handleEventSelect(point);
                else if (point) {setDetail(point); setSelectedPlace({...point});}
              }}><option disabled value="">Выбрать точку</option>{visiblePlaces.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
            </label>}
            <label><input type="checkbox" checked={showNames} onChange={e => setShowNames(e.target.checked)}/> Показывать названия мест</label></aside><section className="city-card"><h2>Город умных людей</h2><p>Наука, спорт и творчество<br/> в нескольких точках на карте</p><img className="city-atom" src="/atom.png" alt="" /></section></div>
          </div>
        </section>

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
                      style={{ background: place.color || '#0067AC' }}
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
          places={places.filter(p => p.visible !== false)}
          onPlace={handlePlaceSelect}
          onCalendar={() => setView('calendar')}
          onPark={() => handlePlaceSelect(places.find(p => /белкин/i.test(p.title)) || fallbackPlacesData[1])}
          isFavorite={isFavorite}
          onToggleFavorite={toggleFavorite}
          onSelectEvent={handleEventSelect}
        />
      )}

      {view === 'calendar' && (
        <CalendarView events={eventsData} onSelectEvent={handleEventSelect} />
      )}
      </main><footer><b>Обнинск ближе</b><span>Независимый городской гид</span></footer>
    </div>
  );
}