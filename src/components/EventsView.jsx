import { useMemo, useState } from 'react';
import { formatDateRu } from '../utils/dates';

export default function EventsView({ events, isFavorite, onToggleFavorite, onSelectEvent, onCalendar, onPark }) {
  const [activeTag, setActiveTag] = useState('all');
  const [onlyFav, setOnlyFav] = useState(false);

  const [period, setPeriod] = useState('');
  const groups = { 'Спорт': ['спорт'], 'Хобби': ['игры', 'мастер-класс'], 'С детьми': ['дети'], 'Культура': ['история', 'музыка', 'театр', 'выставка', 'праздник'] };
  const filtered = useMemo(() => {
    let list = [...events].sort(
      (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)
    );
    if (activeTag !== 'all') list = list.filter((e) => (e.tags || []).some(tag => groups[activeTag]?.includes(tag)));
    if (period) {
      const start = new Date();
      start.setHours(0,0,0,0);
      if (period === 'weekend') start.setDate(start.getDate() + (start.getDay() === 0 ? -1 : (6 - start.getDay())));
      const end = new Date(start);
      end.setDate(end.getDate() + (period === 'weekend' ? 2 : 1));
      list = list.filter(event => { const day = new Date(event.date + 'T00:00:00'); return day >= start && day < end; });
    }
    if (onlyFav) list = list.filter((e) => isFavorite(e.id));
    return list;
  }, [events, activeTag, onlyFav, isFavorite, period]);

  return (
    <div className="feed">
      <div className="chip-row"><button aria-pressed={period === 'today'} onClick={() => setPeriod(period === 'today' ? '' : 'today')}>Сегодня</button><button aria-pressed={period === 'weekend'} onClick={() => setPeriod(period === 'weekend' ? '' : 'weekend')}>На выходных</button><button onClick={onCalendar}>Выбрать дату</button></div>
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
        {Object.keys(groups).map((tag) => (
          <button
            key={tag}
            type="button"
            className={`filter-chip ${activeTag === tag ? 'active' : ''}`}
            onClick={() => { setActiveTag(tag); setOnlyFav(false); }}
          >
            {tag}
          </button>
        ))}
      </div>

      <section className="feature"><span>Выбор на неделю</span><h2>Выходные<br/>в Белкино</h2><p>Парк, прогулка и время для своих.</p><button onClick={onPark}>Смотреть на карте</button><i aria-hidden="true">⚛</i></section>
      <h2>{period === 'weekend' ? 'На выходных' : period === 'today' ? 'Сегодня' : 'Афиша'}</h2>
      <div className="event-grid">{filtered.length === 0 ? (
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
      )}</div>
    </div>
  );
}