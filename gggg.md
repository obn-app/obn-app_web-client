# Проект «Обнинск APP» — Документация Frontend (MVP), версия 2

> Сохранить как `docs/Obninsk_APP_Frontend_Summary_v2.md`.
> Техническая сводка, хронология работ, решённые проблемы, Git-процесс и полный актуальный код клиентской части.
> Стек: React + Vite + MapLibre GL JS (OpenFreeMap, стиль `liberty`). Обновлено: декабрь 2026.

---

## 1. Эволюция проекта и выбор стека

| Этап | Стек | Результат | Статус |
| --- | --- | --- | --- |
| 1. Мобильный старт | Flutter + Dart, `flutter_map`, `latlong2` | Каркас `obninsk_app`, Git/GitHub, эмулятор Pixel 7, NDK 28.x, тайлы OSM, фиксация камеры, тёмная маска с неоновым контуром | Отложен: MVP решено выпускать вебом |
| 2. Веб-прототип | HTML5 / CSS3 / Vanilla JS / Leaflet | Растровая карта OSM без сборщика для проверки концепции | Заменён компонентным стеком |
| 3. Текущий Web MVP | React + Vite + MapLibre GL JS + OpenFreeMap | Векторная карта, контур города с маской, скрытие POI, маркеры с бэкенда и fallback, лента, афиша, календарь, избранное | Актуальная рабочая версия |

Причина перехода к вебу: скорость выпуска MVP и отсутствие затрат на сборку/публикацию мобильных клиентов. MapLibre выбран вместо Leaflet ради векторной отрисовки и программного управления стилями слоёв на лету.

---

## 2. Хронология работ текущей сессии

1. **Обновление окружения и репозитория.** `git pull` обновлений, разбор ошибки `"vite" не является внутренней или внешней командой` (отсутствовал `node_modules` после клонирования/пула) → `npm install`. Разбор синтаксиса `npm run dev -- --host`.
2. **Лента мест и переключатель «Карта / Лента».** Состояние `view`, оверлей ленты поверх карты (`z-index: 5` под шапкой `z-index: 10`), список мест запоминается в состояние `places` в момент загрузки маркеров. Карта не размонтируется при переключении — камера и маркеры сохраняются.
3. **Переход с карточки на карту.** `markersRef` переведён с массива на объект `{ key: marker }`; состояние `selectedPlace`; эффект делает `flyTo` к пину, открывает его попап и закрывает попапы остальных маркеров. Повторный клик по той же карточке работает за счёт нового объекта в состоянии.
4. **Удаление серого пунктира старой границы.** Пунктир принадлежал базовой подложке OpenFreeMap (административные границы). Слои с `boundary` / `admin` в id скрываются при загрузке стиля, как ранее скрывались POI.
5. **Афиша мероприятий с тегами.** Локальный источник `src/events.json` (10 тестовых мероприятий, декабрь 2026 — январь 2027), компонент `EventsView`: чипы уникальных тегов, фильтр «★ Избранное», сортировка по дате/времени, карточки с датой, площадкой, ценой и тегами.
6. **Календарь.** Компонент `CalendarView`: сетка месяца (неделя с понедельника), навигация ←/→, подсветка сегодняшнего дня, фиолетовые точки на днях с мероприятиями, выбор дня и список событий дня под сеткой.
7. **Избранное.** Хук `useFavorites` с персистом в `localStorage` (ключ `obninsk_app_favorites`), звёзды на карточках мест и мероприятий, фильтры «Избранное» в ленте и афише. Отметки переживают перезагрузку страницы.
8. **Переключатель расширен до 4 режимов:** Карта | Лента | Афиша | Календарь. Чекбокс POI показывается только в режиме карты.
9. **Интеграция нового эндпоинта бэкенда.** Переход с `GET /api/places` на `GET /api/v1/map/objects?west&east&south&north`. Разбор и фикс CORS (пустой `VITE_API_URL` + прокси Vite), перенос fetch внутрь `map.on('load')`, функция `extractList` для массива или обёртки `{objects|items|data}`, поддержка ключей координат `lng/lat`, `longitude/latitude`, `lon/lat`, отсутствие `visible` трактуется как «видимо».
10. **Git-процесс команды.** Перенос незакоммиченных правок в ветку `dev`: `stash push` → `checkout -b dev origin/dev` → `stash pop` (автослияние без конфликтов) → `commit` → `push`. Разбор ошибок checkout и конфликтов.

---

## 3. Текущая файловая структура клиента

```
obn-app_web-client/
├── index.html                  # глобальный скрипт/стили MapLibre (window.maplibregl)
├── vite.config.js              # react-плагин, exclude maplibre-gl, прокси /api -> 127.0.0.1:8000
├── .env                        # VITE_API_URL= (пусто при работе через прокси)
├── package.json
└── src/
    ├── main.jsx                # точка входа React
    ├── index.css               # очищен от flex-центрирования шаблона Vite
    ├── App.jsx                 # карта, маска, контур, маркеры, режимы, переходы, запрос объектов
    ├── App.css                 # холст, шапка, переключатель, лента, карточки, чипы, календарь
    ├── obninsk_border.json     # контур города [lng, lat] — вырез маски и линия границы
    ├── places.json             # fallback-справочник мест (id, title, description, lat, lng, color, visible)
    ├── events.json             # 10 тестовых мероприятий (date, time, place, location, tags, price)
    ├── utils/
    │   └── dates.js            # parseEventDate / dateKey / formatDateRu
    ├── hooks/
    │   └── useFavorites.js     # избранное + localStorage
    └── components/
        ├── EventsView.jsx      # афиша: теги, избранное, карточки мероприятий
        └── CalendarView.jsx    # сетка месяца, точки событий, список дня
```

---

## 4. Реализованная логика

### 4.1. Карта и визуальная изоляция города
- Центр `[36.6010, 55.1040]`; стартовый `fitBounds` по крайним точкам контура `[36.5371, 55.0518] — [36.6652, 55.1566]` с padding 45px; `minZoom 9.5`, `maxZoom 18`, `maxBounds` региона.
- Четыре GeoJSON-слоя поверх подложки: (А) тёмная маска `#10121A`, opacity 0.6, снаружи контура; (Б) заливка города `#5B4DFF`, opacity 0.05; (В) ореол границы (`line-blur: 4`); (Г) чёткая линия `#6C5CE7`, 2px.
- Кастомизация подложки: скрытие системных POI (чекбокс в шапке), перекраска зданий в `#dcdde1`, скрытие пунктирных админграниц (`boundary` / `admin`).

### 4.2. Данные и отказоустойчивость
- Запрос объектов выполняется внутри `map.on('load')` в `try/catch`; при любой ошибке — fallback на `places.json` (и маркеры, и лента).
- `extractList` принимает массив или обёртку `{objects}` / `{items}` / `{data}`.
- Координаты: `lng ?? longitude ?? lon`, `lat ?? latitude`; невалидные точки пропускаются; `visible === false` скрывает, отсутствие поля — показывает.

### 4.3. Режимы интерфейса
- `view`: `map | feed | events | calendar`. Лента/афиша/календарь — оверлеи `.feed` поверх карты; шапка с переключателем всегда доступна.
- Лента: чипы «Все места / ★ Избранное», карточки с цветной точкой маркера и звездой; клик — переход на карту с перелётом и попапом.
- Афиша: чипы тегов + «★ Избранное»; клик по мероприятию — перелёт к площадке и временный попап с датой/временем/местом (один одновременно, предыдущий удаляется).
- Календарь: текущий месяц по умолчанию, точки на днях с событиями, выбор дня, список дня; клик по событию — тот же перелёт.
- Избранное: единый список id в `localStorage`, звёзды с `stopPropagation`, чтобы не触发 переход по карточке.

---

## 5. Решённые технические проблемы

| Симптом / ошибка | Причина | Решение |
| --- | --- | --- |
| Белый экран вместо карты | `index.css` шаблона Vite центрировал body flex-ом, контейнер карты схлопывался | `index.css` очищен; явные `100vw/100vh` в `App.css` |
| Сбой сборки Web Worker maplibre-gl | Оптимизатор зависимостей Vite пересобирал CSP-воркер | `optimizeDeps.exclude: ['maplibre-gl']`, глобальный скрипт в `index.html`, `npx vite --force` |
| `ERR_CONNECTION_REFUSED` на `localhost:8000` | Браузер пользователя искал бэкенд на своём устройстве | Относительный путь `/api/...`, пустой `VITE_API_URL`, прокси Vite |
| HTML-заглушка ngrok вместо JSON | Бесплатный туннель перехватывал запросы | Заголовок `ngrok-skip-browser-warning: true`, один домен через прокси |
| `"vite" не является внутренней или внешней командой` | Не установлен `node_modules` после клонирования/пула | `npm install`, затем `npm run dev` |
| `npm warn Unknown cli config "--host"` | Флаг ушёл в npm, а не в скрипт | `npm run dev -- --host` (или просто `npm run dev`, если `--host` уже в скрипте) |
| CORS: `No 'Access-Control-Allow-Origin'` на preflight | `VITE_API_URL=http://127.0.0.1:8000` отправлял браузер напрямую на другой origin | `VITE_API_URL=` (пусто) + перезапуск dev-сервера; запрос через прокси того же домена |
| `Uncaught TypeError: Failed to fetch at App.jsx:14` | fetch вставлен на верхний уровень модуля, вне React и try/catch | Перенос запроса внутрь `try/catch` в `map.on('load')` |
| `error: Your local changes ... would be overwritten by checkout` | Незакоммиченный `App.jsx` отличался от версии в `dev` | `git stash push` → `checkout dev` → `git stash pop` → коммит и пуш в `dev` |
| Серый пунктир старой границы на карте | Административные границы базовой подложки OpenFreeMap | Скрытие слоёв с `boundary` / `admin` в id при загрузке стиля |

---

## 6. Взаимодействие с бэкендом

- Прокси: `'/api' -> http://127.0.0.1:8000`, `changeOrigin: true`. Новый путь `/api/v1/...` попадает под тот же префикс — конфиг менять не нужно.
- `.env`: `VITE_API_URL=` пусто для локальной разработки; абсолютный адрес допустим только при настроенном CORS на бэкенде (продакшн-домен).
- Текущий контракт: `GET /api/v1/map/objects?west=-180&east=180&south=-90&north=90` (bbox; в перспективе — границы видимой карты через `map.getBounds()`).
- Ответ: массив объектов либо обёртка; поля мест — `id, title, description, lat/lng (или longitude/latitude, lon/lat), category, color, visible, image_url`.
- Fallback: `src/places.json` при сетевой ошибке или не-2xx.
- Мероприятия пока локальны (`src/events.json`); план — `GET /api/events` по аналогии, без переделки UI.
- Для продакшна бэкендеру нужен CORS-middleware:

```python
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],  # + продакшн-домен
    allow_methods=["*"],
    allow_headers=["*"],
)
```

---

## 7. Git-процесс команды

```bash
# Обновить существующую локальную копию
git status
git pull origin main            # или своя ветка

# Если есть незакоммиченные правки
git add . && git commit -m "feat: ..." && git pull origin main
# либо временно спрятать: git stash && git pull && git stash pop

# Работа в командной ветке dev
git fetch origin
git branch -r                   # точные имена удалённых веток
git checkout -b dev origin/dev  # или git checkout dev, если локальная уже есть
git pull origin dev

# Перенос незакоммиченных правок из main в dev
git stash push -m "описание правок"
git checkout dev
git stash pop                   # при конфликтах — разрешить в VS Code, git add .
git add .
git commit -m "feat: ..."
git push                        # ветка уже связана с origin/dev

# Проверка
git status                      # On branch dev, working tree clean
git log --oneline -5
```

Конфликты: маркеры `<<<<<<< / ======= / >>>>>>>` разрешаются в VS Code (Accept Current / Incoming / Both), затем `git add .` и коммит слияния. Слияние `dev → main` — через Pull Request на GitHub.

---

## 8. Актуальный код ключевых файлов

### 8.1. `src/App.jsx`

```jsx
import { useEffect, useRef, useState } from 'react';
import fallbackPlacesData from './places.json';
import eventsData from './events.json';
import obninskBorder from './obninsk_border.json';
import EventsView from './components/EventsView';
import CalendarView from './components/CalendarView';
import { useFavorites } from './hooks/useFavorites';
import { formatDateRu } from './utils/dates';
import './App.css';

// Берем движок MapLibre из глобального объекта window (подключен в index.html)
const maplibregl = window.maplibregl;

// ВАЖНО: при работе через прокси Vite в .env должно быть VITE_API_URL= (пусто).
// Абсолютный адрес здесь отправляет браузер напрямую на бэкенд и ловит CORS.
const API_URL = import.meta.env.VITE_API_URL || '';

// Bbox запроса объектов: весь мир, чтобы сервер вернул всё, что у него есть
const OBJECTS_QUERY = 'west=-180&east=180&south=-90&north=90';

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

const VIEWS = [
  { id: 'map', label: 'Карта' },
  { id: 'feed', label: 'Лента' },
  { id: 'events', label: 'Афиша' },
  { id: 'calendar', label: 'Календарь' },
];

// Новый эндпоинт может вернуть массив или обёртку — достаём список из любого варианта
function extractList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.objects)) return data.objects;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.data)) return data.data;
  return null;
}

export default function App() {
  const mapContainer = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef({});      // { key: marker } — поиск маркера по id места
  const eventPopupRef = useRef(null); // попап мероприятия, чтобы не плодить окна

  const [showDefaultMapIcons, setShowDefaultMapIcons] = useState(false);
  const [view, setView] = useState('map');                  // 'map' | 'feed' | 'events' | 'calendar'
  const [places, setPlaces] = useState([]);                 // список мест для ленты и маркеров
  const [selectedPlace, setSelectedPlace] = useState(null); // место, выбранное из ленты
  const [feedOnlyFav, setFeedOnlyFav] = useState(false);    // фильтр «только избранное» в ленте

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
        // visible может отсутствовать у объектов нового API — скрываем только явный false
        if (place.visible === false) return;

        const lng = Number(place.lng ?? place.longitude ?? place.lon);
        const lat = Number(place.lat ?? place.latitude);
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;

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

      // 1. Кастомизация подложки: POI, здания и серые пунктирные админграницы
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

      // 4. Загружаем объекты с бэкенда; при ошибке используем fallbackPlacesData
      try {
        const res = await fetch(`${API_URL}/api/v1/map/objects?${OBJECTS_QUERY}`, {
          headers: { 'ngrok-skip-browser-warning': 'true' }
        });
        if (!res.ok) {
          throw new Error(`Ошибка ответа сервера: ${res.status}`);
        }
        const data = await res.json();
        const list = extractList(data) ?? fallbackPlacesData;
        setPlaces(list);
        renderMarkers(list);
      } catch (err) {
        console.error('Не удалось загрузить объекты с бэкенда, используем локальный JSON:', err);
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

  // Перелёт к месту, выбранному из ленты, и открытие его попапа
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

  // Клик по карточке места в ленте
  const handlePlaceSelect = (place) => {
    setView('map');
    // Новый объект, чтобы эффект срабатывал и при повторном клике на ту же карточку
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
```

### 8.2. `src/App.css`

```css
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html, body, #root {
  width: 100vw;
  height: 100vh;
  margin: 0;
  padding: 0;
  overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

.app-container {
  position: relative;
  width: 100vw;
  height: 100vh;
}

.header {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 10;
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(8px);
  padding: 10px 16px;
  border-radius: 12px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
}

.header h1 {
  font-size: 16px;
  font-weight: 600;
  color: #1a1a1a;
  margin-bottom: 8px;
}

.controls {
  display: flex;
  gap: 8px;
  font-size: 13px;
}

.controls label {
  display: flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  color: #333;
}

.map-container {
  position: absolute;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
}

/* Переключатель режимов: Карта / Лента / Афиша / Календарь */
.view-switcher {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  background: rgba(0, 0, 0, 0.06);
  padding: 3px;
  border-radius: 8px;
  margin-bottom: 8px;
}

.view-switcher button {
  border: none;
  background: transparent;
  padding: 6px 14px;
  font-size: 13px;
  font-weight: 500;
  color: #555;
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.view-switcher button:hover {
  background: rgba(0, 0, 0, 0.08);
}

.view-switcher button.active {
  background: #ffffff;
  color: #1a1a1a;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
}

/* Оверлей ленты / афиши / календаря поверх карты (ниже шапки) */
.feed {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 5;
  overflow-y: auto;
  background: #f4f5f9;
  padding: 120px 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  scrollbar-width: thin;
  scrollbar-color: #c7c9e2 #eceef4;
}

.feed::-webkit-scrollbar { width: 10px; }
.feed::-webkit-scrollbar-track { background: #eceef4; }
.feed::-webkit-scrollbar-thumb {
  background: #c7c9e2;
  border-radius: 8px;
  border: 2px solid #eceef4;
}
.feed::-webkit-scrollbar-thumb:hover { background: #5b4dff; }

.feed-empty {
  color: #777;
  font-size: 14px;
  text-align: center;
  margin-top: 40px;
}

/* Карточка места */
.place-card {
  background: #ffffff;
  border-radius: 12px;
  padding: 14px 16px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.place-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
}

.place-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.place-card h3 {
  font-size: 15px;
  font-weight: 600;
  color: #1a1a1a;
  margin-bottom: 6px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.place-card__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.place-card p {
  font-size: 13px;
  color: #555;
  line-height: 1.45;
}

/* Чипы фильтров */
.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 4px;
}

.filter-chip {
  border: 1px solid #dcdde5;
  background: #ffffff;
  border-radius: 999px;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 500;
  color: #444;
  cursor: pointer;
  transition: all 0.15s ease;
}

.filter-chip:hover {
  border-color: #5b4dff;
  color: #5b4dff;
}

.filter-chip.active {
  background: #5b4dff;
  border-color: #5b4dff;
  color: #ffffff;
}

/* Звёздочка избранного */
.star-btn {
  border: none;
  background: transparent;
  font-size: 18px;
  line-height: 1;
  padding: 2px;
  cursor: pointer;
  color: #c3c7d1;
  transition: color 0.15s ease, transform 0.1s ease;
}

.star-btn:hover { transform: scale(1.15); }
.star-btn--active { color: #f5b301; }

/* Карточка мероприятия */
.event-card {
  background: #ffffff;
  border-radius: 12px;
  padding: 14px 16px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.event-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
}

.event-card__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.event-card__date {
  font-size: 12px;
  font-weight: 600;
  color: #5b4dff;
  text-transform: capitalize;
}

.event-card__title {
  font-size: 15px;
  font-weight: 600;
  color: #1a1a1a;
  margin-bottom: 4px;
}

.event-card__meta {
  font-size: 12px;
  color: #777;
  margin-bottom: 6px;
}

.event-card__description {
  font-size: 13px;
  color: #555;
  line-height: 1.45;
  margin-bottom: 8px;
}

.event-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tag-chip {
  font-size: 11px;
  font-weight: 500;
  background: rgba(91, 77, 255, 0.1);
  color: #5b4dff;
  padding: 2px 8px;
  border-radius: 999px;
}

/* Календарь */
.calendar__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.calendar__month {
  font-size: 15px;
  font-weight: 600;
  color: #1a1a1a;
  text-transform: capitalize;
}

.calendar__nav {
  border: 1px solid #dcdde5;
  background: #ffffff;
  border-radius: 8px;
  width: 34px;
  height: 34px;
  font-size: 16px;
  cursor: pointer;
  color: #444;
}

.calendar__nav:hover {
  border-color: #5b4dff;
  color: #5b4dff;
}

.calendar__grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
  background: #ffffff;
  padding: 10px;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.calendar__weekday {
  font-size: 11px;
  color: #888;
  text-align: center;
  padding: 2px 0 6px;
}

.calendar__day {
  position: relative;
  aspect-ratio: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: #f4f5f9;
  border-radius: 8px;
  font-size: 13px;
  color: #333;
  cursor: pointer;
}

.calendar__day:hover { background: #e9eaf3; }
.calendar__day--empty { background: transparent; cursor: default; }
.calendar__day--today { box-shadow: inset 0 0 0 2px #5b4dff; }
.calendar__day--selected { background: #5b4dff; color: #ffffff; }

.calendar__dot {
  position: absolute;
  bottom: 5px;
  left: 50%;
  transform: translateX(-50%);
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #5b4dff;
}

.calendar__day--selected .calendar__dot { background: #ffffff; }

.calendar__events {
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
```

### 8.3. `vite.config.js`

```js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ['maplibre-gl']
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true
      }
    }
  }
})
```

### 8.4. `.env`

```
VITE_API_URL=
```

### 8.5. `index.html` (фрагмент подключения MapLibre)

```html
<!-- В <head>: стили и глобальный скрипт движка, чтобы Vite не трогал Web Worker -->
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@4/dist/maplibre-gl.css" />
<script src="https://unpkg.com/maplibre-gl@4/dist/maplibre-gl.js"></script>
```

### 8.6. `src/main.jsx` и `src/index.css`

```jsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

```css
/* Очищен от центрирующего flex-контейнера шаблона Vite: размеры задаются в App.css */
```

### 8.7. `src/events.json`

```json
[
  {
    "id": "ev-1",
    "title": "Лекция «История первой в мире АЭС»",
    "description": "Лекторий музея: как Обнинск стал городом первой атомной станции и что это изменило для наукограда.",
    "date": "2026-12-10",
    "time": "16:00",
    "place": "Музей истории Обнинска",
    "location": { "lng": 36.6000, "lat": 55.0905 },
    "tags": ["история", "лекция"],
    "price": "бесплатно"
  },
  {
    "id": "ev-2",
    "title": "Выставка «Новогодняя открытка XX века»",
    "description": "Открытие выставки советских новогодних открыток из фондов музея и частных коллекций.",
    "date": "2026-12-12",
    "time": "15:00",
    "place": "Музей истории Обнинска",
    "location": { "lng": 36.6000, "lat": 55.0905 },
    "tags": ["выставка", "история"],
    "price": "бесплатно"
  },
  {
    "id": "ev-3",
    "title": "Мастер-класс «Новогодняя игрушка своими руками»",
    "description": "Роспись деревянных ёлочных игрушек для детей и родителей, материалы выдаются на месте.",
    "date": "2026-12-13",
    "time": "11:00",
    "place": "Музей истории Обнинска",
    "location": { "lng": 36.6000, "lat": 55.0905 },
    "tags": ["дети", "мастер-класс"],
    "price": "300 ₽"
  },
  {
    "id": "ev-4",
    "title": "Квиз «Наукоград: факты и мифы»",
    "description": "Командная интеллектуальная игра про Обнинск, науку и кино. Сбор команд за 15 минут до начала.",
    "date": "2026-12-18",
    "time": "19:00",
    "place": "Дом учёных",
    "location": { "lng": 36.6035, "lat": 55.0960 },
    "tags": ["игры", "история"],
    "price": "200 ₽"
  },
  {
    "id": "ev-5",
    "title": "Открытие главной ёлки города",
    "description": "Праздничная программа с Дедом Морозом, хороводом и световым шоу у новогодней ёлки.",
    "date": "2026-12-19",
    "time": "12:00",
    "place": "Городской парк",
    "location": { "lng": 36.5965, "lat": 55.0935 },
    "tags": ["праздник", "дети"],
    "price": "бесплатно"
  },
  {
    "id": "ev-6",
    "title": "Новогодний концерт духового оркестра",
    "description": "Праздничная программа из классики и саундтреков к зимним фильмам в большом зале ДК.",
    "date": "2026-12-20",
    "time": "18:00",
    "place": "ДК ФЭИ",
    "location": { "lng": 36.6060, "lat": 55.0980 },
    "tags": ["музыка", "праздник"],
    "price": "от 500 ₽"
  },
  {
    "id": "ev-7",
    "title": "Спектакль «Ночь перед Рождеством»",
    "description": "Премьера зимнего спектакля по повести Н. В. Гоголя в двух действиях.",
    "date": "2026-12-25",
    "time": "19:00",
    "place": "Обнинский драматический театр",
    "location": { "lng": 36.6085, "lat": 55.0995 },
    "tags": ["театр"],
    "price": "от 700 ₽"
  },
  {
    "id": "ev-8",
    "title": "Зимний забег «Декабрьские морозы»",
    "description": "Любительский забег на 5 км по аллеям городского парка. Регистрация участников с 9:00.",
    "date": "2026-12-27",
    "time": "10:00",
    "place": "Городской парк",
    "location": { "lng": 36.5965, "lat": 55.0935 },
    "tags": ["спорт"],
    "price": "бесплатно"
  },
  {
    "id": "ev-9",
    "title": "Рождественская ярмарка",
    "description": "Городские ряды с подарками, глинтвейном и уличной едой, каток и фотозоны в парке.",
    "date": "2027-01-07",
    "time": "11:00",
    "place": "Городской парк",
    "location": { "lng": 36.5965, "lat": 55.0935 },
    "tags": ["праздник", "ярмарка"],
    "price": "бесплатно"
  },
  {
    "id": "ev-10",
    "title": "Экскурсия «Шуховская башня и усадьба Белкино»",
    "description": "Автобусно-пешеходная экскурсия по главным историческим точкам севера города.",
    "date": "2027-01-10",
    "time": "13:00",
    "place": "Усадьба Белкино",
    "location": { "lng": 36.6320, "lat": 55.1240 },
    "tags": ["экскурсия", "история"],
    "price": "450 ₽"
  }
]
```

### 8.8. `src/utils/dates.js`

```js
// '2026-12-19' -> Date без сюрпризов с часовыми поясами
export function parseEventDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// Date -> '2026-12-19' (ключ для сравнения и календаря)
export function dateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// '2026-12-19' -> 'сб, 19 декабря'
export function formatDateRu(iso) {
  return parseEventDate(iso).toLocaleDateString('ru-RU', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  });
}
```

### 8.9. `src/hooks/useFavorites.js`

```js
import { useState, useCallback, useEffect } from 'react';

const STORAGE_KEY = 'obninsk_app_favorites';

export function useFavorites() {
  const [favorites, setFavorites] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Сохраняем в localStorage при каждом изменении
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // приватный режим и т.п. — просто игнорируем
    }
  }, [favorites]);

  const toggleFavorite = useCallback((id) => {
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }, []);

  const isFavorite = useCallback((id) => favorites.includes(id), [favorites]);

  return { favorites, toggleFavorite, isFavorite };
}
```

### 8.10. `src/components/EventsView.jsx`

```jsx
import { useMemo, useState } from 'react';
import { formatDateRu } from '../utils/dates';

export default function EventsView({ events, isFavorite, onToggleFavorite, onSelectEvent }) {
  const [activeTag, setActiveTag] = useState('all');
  const [onlyFav, setOnlyFav] = useState(false);

  // Уникальные теги из всех мероприятий
  const tags = useMemo(() => {
    const set = new Set();
    events.forEach((e) => (e.tags || []).forEach((t) => set.add(t)));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ru'));
  }, [events]);

  const filtered = useMemo(() => {
    let list = [...events].sort(
      (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)
    );
    if (activeTag !== 'all') list = list.filter((e) => (e.tags || []).includes(activeTag));
    if (onlyFav) list = list.filter((e) => isFavorite(e.id));
    return list;
  }, [events, activeTag, onlyFav, isFavorite]);

  return (
    <div className="feed">
      <div className="chip-row">
        <button
          type="button"
          className={`filter-chip ${activeTag === 'all' && !onlyFav ? 'active' : ''}`}
          onClick={() => { setActiveTag('all'); setOnlyFav(false); }}
        >
          Все
        </button>
        <button
          type="button"
          className={`filter-chip ${onlyFav ? 'active' : ''}`}
          onClick={() => setOnlyFav((v) => !v)}
        >
          ★ Избранное
        </button>
        {tags.map((tag) => (
          <button
            key={tag}
            type="button"
            className={`filter-chip ${activeTag === tag ? 'active' : ''}`}
            onClick={() => { setActiveTag(tag); setOnlyFav(false); }}
          >
            #{tag}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="feed-empty">
          {onlyFav ? 'В избранном пока пусто — нажмите ★ на карточке' : 'Мероприятий не найдено'}
        </p>
      ) : (
        filtered.map((event) => (
          <article key={event.id} className="event-card" onClick={() => onSelectEvent(event)}>
            <div className="event-card__head">
              <span className="event-card__date">
                {formatDateRu(event.date)} · {event.time}
              </span>
              <button
                type="button"
                className={`star-btn ${isFavorite(event.id) ? 'star-btn--active' : ''}`}
                onClick={(e) => { e.stopPropagation(); onToggleFavorite(event.id); }}
                title="В избранное"
              >
                ★
              </button>
            </div>
            <h3 className="event-card__title">{event.title}</h3>
            <p className="event-card__meta">
              {event.place}
              {event.price ? ` · ${event.price}` : ''}
            </p>
            <p className="event-card__description">{event.description}</p>
            <div className="event-card__tags">
              {(event.tags || []).map((t) => (
                <span key={t} className="tag-chip">#{t}</span>
              ))}
            </div>
          </article>
        ))
      )}
    </div>
  );
}
```

### 8.11. `src/components/CalendarView.jsx`

```jsx
import { useMemo, useState } from 'react';
import { dateKey, formatDateRu } from '../utils/dates';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export default function CalendarView({ events, onSelectEvent }) {
  const today = new Date();
  const [monthDate, setMonthDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState(dateKey(today));

  // Мероприятия, сгруппированные по дню: { '2026-12-19': [event, ...] }
  const eventsByDay = useMemo(() => {
    const map = {};
    events.forEach((e) => {
      (map[e.date] = map[e.date] || []).push(e);
    });
    Object.values(map).forEach((list) => list.sort((a, b) => a.time.localeCompare(b.time)));
    return map;
  }, [events]);

  // Сетка дней: пустые ячейки до 1-го числа (неделя с понедельника) + все дни месяца
  const cells = useMemo(() => {
    const year = monthDate.getFullYear();
    const month = monthDate.getMonth();
    const offset = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const arr = [];
    for (let i = 0; i < offset; i++) arr.push(null);
    for (let d = 1; d <= daysInMonth; d++) arr.push(new Date(year, month, d));
    return arr;
  }, [monthDate]);

  const monthLabel = monthDate.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  const shiftMonth = (delta) =>
    setMonthDate((d) => new Date(d.getFullYear(), d.getMonth() + delta, 1));

  const dayEvents = eventsByDay[selectedDay] || [];

  return (
    <div className="feed">
      <div className="calendar__header">
        <button type="button" className="calendar__nav" onClick={() => shiftMonth(-1)}>←</button>
        <span className="calendar__month">{monthLabel}</span>
        <button type="button" className="calendar__nav" onClick={() => shiftMonth(1)}>→</button>
      </div>

      <div className="calendar__grid">
        {WEEKDAYS.map((w) => (
          <div key={w} className="calendar__weekday">{w}</div>
        ))}
        {cells.map((date, i) => {
          if (!date) return <div key={`empty-${i}`} className="calendar__day calendar__day--empty" />;
          const key = dateKey(date);
          const hasEvents = Boolean(eventsByDay[key]?.length);
          const isToday = key === dateKey(new Date());
          const isSelected = key === selectedDay;
          return (
            <button
              key={key}
              type="button"
              className={[
                'calendar__day',
                isToday ? 'calendar__day--today' : '',
                isSelected ? 'calendar__day--selected' : '',
              ].join(' ').trim()}
              onClick={() => setSelectedDay(key)}
            >
              {date.getDate()}
              {hasEvents && <span className="calendar__dot" />}
            </button>
          );
        })}
      </div>

      <div className="calendar__events">
        {dayEvents.length === 0 ? (
          <p className="feed-empty">На {formatDateRu(selectedDay)} мероприятий нет</p>
        ) : (
          dayEvents.map((event) => (
            <article key={event.id} className="event-card" onClick={() => onSelectEvent(event)}>
              <div className="event-card__head">
                <span className="event-card__date">{event.time}</span>
              </div>
              <h3 className="event-card__title">{event.title}</h3>
              <p className="event-card__meta">{event.place}</p>
              <div className="event-card__tags">
                {(event.tags || []).map((t) => (
                  <span key={t} className="tag-chip">#{t}</span>
                ))}
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
```

---

## 9. Запуск и чек-лист проверки

```bash
npm install                 # после клонирования/пула, если менялся package.json
npm run dev                 # если в скрипте dev уже есть --host
npm run dev -- --host       # иначе: доступ по сети/туннелю
npx vite --force            # сброс кэша зависимостей после правок vite.config.js
```

Чек-лист приёмки:
1. Карта рендерится на весь экран; контур города и тёмная маска на месте; серого пунктира старых границ нет.
2. Переключатель: Карта | Лента | Афиша | Календарь; чекбокс POI виден только в режиме карты и мгновенно переключает значки подложки.
3. Лента: карточки мест с цветной точкой и звездой; клик — перелёт к пину и открытый попап; повторный клик по той же карточке тоже работает; попапы остальных маркеров закрываются.
4. Афиша: чипы тегов фильтруют список; «★ Избранное» показывает только отмеченное; клик по мероприятию — перелёт к площадке с попапом «дата, время · место».
5. Календарь: текущий месяц, сегодняшний день обведён, дни с событиями помечены точкой; выбор дня показывает список; стрелки листают месяцы (декабрь 2026 / январь 2027).
6. Избранное: звёзды сохраняются после перезагрузки страницы (localStorage).
7. Сеть: запрос `objects?west=...` в Network идёт на `http://localhost:5173/api/v1/...` со статусом 200; при остановленном бэкенде приложение молча уходит на fallback без красных ошибок в консоли.
8. Повторные переключения режимов не пересоздают карту и не дублируют маркеры/попапы.

---

## 10. Чек-лист требований от смежных ролей

- **Бэкендер:** стабильный контракт `GET /api/v1/map/objects` (bbox-параметры, формат обёртки, имена полей координат), документация HTTP-ошибок (404/500) для уведомлений в UI, CORS для продакшн-домена, в перспективе `GET /api/events`.
- **Аналитик:** обязательные/nullable атрибуты карточки места и мероприятия, справочник категорий и тегов, актуальное наполнение базы достопримечательностей и афиши Обнинска.
- **Дизайнер:** макеты Figma (карточка места, боковая/нижняя панель по клику на пин, фильтры по категориям), кастомные SVG-иконки маркеров (места vs мероприятия), финальная палитра HEX для карты, контура и интерфейса.

---

## 11. Итоговый статус и следующие шаги

Веб-клиент полностью работоспособен: векторная карта Обнинска с административной границей и маской, скрытые системные POI и пунктирные границы, маркеры с бэкенда (`/api/v1/map/objects`) с fallback на `places.json`, лента мест, афиша мероприятий с тегами, календарь событий и избранное с персистом; все переходы «карточка → карта» работают с плавным перелётом и попапами.

Ближайшие шаги:
1. Маркеры мероприятий на карте отдельным цветом/иконкой и слой событий.
2. Детальная панель места/мероприятия (боковая или нижняя) вместо попапа, картинки `image_url`.
3. Фильтры по категориям мест и запрос объектов по bbox видимой карты (`map.getBounds()`) на `moveend`.
4. Состояния загрузки/ошибок в UI (спиннер, тост о недоступности бэкенда).
5. Мобильная адаптация шапки и оверлеев; при сотнях точек — переход маркеров на `SymbolLayer`/GeoJSON-источник.
6. Типизация (TS или JSDoc + PropTypes) и вынос палитры в CSS-переменные под макеты Figma.