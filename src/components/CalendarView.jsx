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