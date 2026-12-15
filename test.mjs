// test.mjs  (именно .mjs для поддержки import/await на верхнем уровне)
const API_URL = 'http://127.0.0.1:8000';

const res = await fetch(`${API_URL}/api/v1/map/objects/2`, {
  headers: { 'ngrok-skip-browser-warning': 'true' }
});

const data = await res.json();
console.log(JSON.stringify(data, null, 2));