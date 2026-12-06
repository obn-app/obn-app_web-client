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