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