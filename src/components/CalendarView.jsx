import { useMemo, useState } from 'react';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const MONTHS_NOMINATIVE = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

function toDateKey(year, monthIndex, day) {
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function getTodayKey() {
  const now = new Date();
  return toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
}

function formatSelectedDateRu(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' })
    .format(date)
    .toLowerCase();
  const dayMonth = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
  })
    .format(date)
    .toLowerCase();
  return `${weekday}, ${dayMonth}`;
}

function formatEventCardDate(dateKey, time) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(date);
  const weekdayCap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const month = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(date);
  const monthCap = month.charAt(0).toUpperCase() + month.slice(1);
  return `${weekdayCap}, ${d} ${monthCap}${time ? ` · ${time}` : ''}`;
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export default function CalendarView({
  events = [],
  onSelectEvent,
  isFavorite = () => false,
  onToggleFavorite = () => {},
}) {
  const todayKey = useMemo(() => getTodayKey(), []);
  const now = useMemo(() => new Date(), []);

  const [currentYear, setCurrentYear] = useState(now.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayKey);

  // Группируем события по ключу YYYY-MM-DD
  const eventsByDate = useMemo(() => {
    const map = {};
    (Array.isArray(events) ? events : []).forEach((ev) => {
      if (!ev?.date) return;
      if (!map[ev.date]) map[ev.date] = [];
      map[ev.date].push(ev);
    });
    return map;
  }, [events]);

  // Формируем ячейки месяца (понедельник — первый день недели)
  const calendarCells = useMemo(() => {
    const firstDayOfWeek = (new Date(currentYear, currentMonth, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < firstDayOfWeek; i += 1) {
      cells.push({ type: 'empty', key: `empty-start-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateKey = toDateKey(currentYear, currentMonth, day);
      cells.push({
        type: 'day',
        key: dateKey,
        day,
        dateKey,
        hasEvents: Boolean(eventsByDate[dateKey]?.length),
        isToday: dateKey === todayKey,
        isSelected: dateKey === selectedDate,
      });
    }
    return cells;
  }, [currentYear, currentMonth, eventsByDate, todayKey, selectedDate]);

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const selectedEvents = eventsByDate[selectedDate] || [];

  return (
    <div className="calendar-screen">
      {/* Панель переключения месяца с синими кнопками как в макете */}
      <div className="calendar-topbar">
        <button
          type="button"
          className="calendar-arrow-btn"
          onClick={handlePrevMonth}
          aria-label="Предыдущий месяц"
        >
          ←
        </button>

        <h2 className="calendar-month-title">
          {MONTHS_NOMINATIVE[currentMonth]} {currentYear} Г.
        </h2>

        <button
          type="button"
          className="calendar-arrow-btn"
          onClick={handleNextMonth}
          aria-label="Следующий месяц"
        >
          →
        </button>
      </div>

      {/* Белая карточка с сеткой дней */}
      <div className="calendar-card">
        <div className="calendar-weekdays">
          {WEEKDAYS.map((day) => (
            <div key={day} className="calendar-weekday">
              {day}
            </div>
          ))}
        </div>

        <div className="calendar-days-grid">
          {calendarCells.map((cell) => {
            if (cell.type === 'empty') {
              return <div key={cell.key} className="calendar-cell calendar-cell--empty" />;
            }

            return (
              <button
                key={cell.key}
                type="button"
                className={[
                  'calendar-cell',
                  cell.isToday && !cell.isSelected ? 'calendar-cell--today' : '',
                  cell.isSelected ? 'calendar-cell--selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setSelectedDate(cell.dateKey)}
              >
                <span className="calendar-cell__num">{cell.day}</span>
                {cell.hasEvents && <span className="calendar-cell__dot" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* События выбранного дня или пустое состояние */}
      <div className="calendar-day-results">
        {selectedEvents.length === 0 ? (
          <p className="calendar-empty-text">
            На {formatSelectedDateRu(selectedDate)} мероприятий нет
          </p>
        ) : (
          <div className="afisha-grid">
            {selectedEvents.map((ev, index) => {
              const isBlue = index % 3 === 1;
              const firstTag = capitalize(ev.tags?.[0] || 'Событие');
              const fav = isFavorite(ev.id);

              return (
                <article
                  key={ev.id}
                  className={`afisha-card ${isBlue ? 'afisha-card--blue' : ''}`}
                  onClick={() => onSelectEvent?.(ev)}
                >
                  <div>
                    <div className="afisha-card__head">
                      <span className="afisha-tag-pill">{firstTag}</span>
                      <span className="afisha-card__date">
                        {formatEventCardDate(ev.date, ev.time)}
                      </span>
                    </div>
                    <h3 className="afisha-card__title">{ev.title}</h3>
                  </div>

                  <div className="afisha-card__bottom">
                    <p className="afisha-card__meta">
                      {ev.place}
                      {ev.price ? ` · ${ev.price}` : ''}
                    </p>
                    <div className="afisha-card__actions">
                      <button
                        type="button"
                        className={`afisha-star-btn ${fav ? 'afisha-star-btn--active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(ev.id);
                        }}
                        aria-label="В избранное"
                      >
                        ★
                      </button>
                      <span className="afisha-card__arrow" aria-hidden="true">
                        ↗
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}