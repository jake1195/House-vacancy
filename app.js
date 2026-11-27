// Tenant search page: map, filters, results, listing details.

import { requestApi } from './api.js';

const confirmingAccount = new URLSearchParams(location.hash.slice(1)).has('confirmation_token');
if (confirmingAccount) location.replace(`/landlord.html${location.hash}`);

const NAIROBI = [-1.2921, 36.8219];

const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const money = (n) => 'KSh ' + Number(n).toLocaleString();
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- map ----------
const map = L.map('map').setView(NAIROBI, 12);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);

const markers = L.layerGroup().addTo(map);
let anchor = null;        // {lat, lng}
let anchorMarker = null;
let radiusCircle = null;

function setMessage(text, kind = '') {
  const el = $('message');
  el.textContent = text;
  el.className = 'msg ' + kind;
}

function setAnchor(lat, lng) {
  anchor = { lat, lng };
  if (anchorMarker) anchorMarker.setLatLng([lat, lng]);
  else anchorMarker = L.marker([lat, lng], { title: 'Search point' }).addTo(map);
  drawCircle();
  $('anchorText').textContent = `Search point set (${lat.toFixed(4)}, ${lng.toFixed(4)}).`;
}

function drawCircle() {
  if (radiusCircle) { map.removeLayer(radiusCircle); radiusCircle = null; }
  if (!anchor) return;
  radiusCircle = L.circle([anchor.lat, anchor.lng], {
    radius: Number($('radius').value) * 1000,
    color: '#0e5c63', weight: 2, fillOpacity: 0.06,
  }).addTo(map);
}

function clearAnchor() {
  anchor = null;
  if (anchorMarker) { map.removeLayer(anchorMarker); anchorMarker = null; }
  if (radiusCircle) { map.removeLayer(radiusCircle); radiusCircle = null; }
  $('anchorText').textContent = 'No search point set. Showing all vacancies.';
}

map.on('click', (e) => setAnchor(e.latlng.lat, e.latlng.lng));
$('radius').addEventListener('change', drawCircle);
$('btnClear').addEventListener('click', () => { clearAnchor(); search(); });

$('btnLocate').addEventListener('click', () => {
  if (!navigator.geolocation) {
    setMessage('Your browser does not support location. Click the map to set a search point.', 'error');
    return;
  }
  setMessage('Finding your location...');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      setAnchor(pos.coords.latitude, pos.coords.longitude);
      map.setView([pos.coords.latitude, pos.coords.longitude], 13);
      setMessage('');
      search();
    },
    () => setMessage('Location was blocked or unavailable. Click the map to set a search point instead.', 'error'),
    { timeout: 10000 }
  );
});

// ---------- search ----------
async function search() {
  const params = new URLSearchParams();
  if (anchor) {
    params.set('lat', anchor.lat);
    params.set('lng', anchor.lng);
    params.set('radius', $('radius').value);
  }
  if ($('maxRent').value) params.set('max_rent', $('maxRent').value);
  if ($('type').value) params.set('type', $('type').value);
  if ($('bedrooms').value) params.set('bedrooms', $('bedrooms').value);

  $('btnSearch').disabled = true;
  setMessage('Searching...');
  try {
    const data = await requestApi(`/properties?${params}`);
    render(data.properties);
    setMessage('');
  } catch (err) {
    setMessage(err.message || 'Could not reach the server.', 'error');
  } finally {
    $('btnSearch').disabled = false;
  }
}
$('btnSearch').addEventListener('click', search);

function render(list) {
  markers.clearLayers();
  const results = $('results');
  results.innerHTML = '';

  if (list.length === 0) {
    $('resultsHead').textContent = 'No vacancies match these filters.';
    results.innerHTML = '<p class="hint">Try a larger radius, a higher maximum rent, or clear the search point.</p>';
    return;
  }
  $('resultsHead').textContent = `${list.length} vacanc${list.length === 1 ? 'y' : 'ies'} found`;

  const bounds = [];
  for (const p of list) {
    const distance = p.distance_km != null ? `About ${p.distance_km} km away (straight line)` : '';
    const photo = p.photo
      ? `<img src="${esc(p.photo)}" alt="Photo of ${esc(p.title)}" loading="lazy">`
      : '<div class="no-photo">No photo</div>';

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card';
    card.innerHTML = `${photo}
      <div class="card-body">
        <div class="price">${money(p.rent_amount)} <span class="meta">/ month</span></div>
        <h3>${esc(p.title)}</h3>
        <div class="meta">${esc(cap(p.property_type))} &middot; ${p.bedrooms} bed &middot; ${esc(p.location_name)}</div>
        ${p.demo ? '<div class="meta">Sample listing</div>' : ''}
        <div class="meta">${esc(distance)}</div>
      </div>`;
    card.addEventListener('click', () => openDetails(p.id));
    results.appendChild(card);

    const popup = document.createElement('div');
    popup.innerHTML = `<strong>${esc(p.title)}</strong><br>${money(p.rent_amount)}<br>`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn small';
    btn.textContent = 'View details';
    btn.addEventListener('click', () => openDetails(p.id));
    popup.appendChild(btn);

    L.marker([p.latitude, p.longitude]).bindPopup(popup).addTo(markers);
    bounds.push([p.latitude, p.longitude]);
  }
  if (anchor) bounds.push([anchor.lat, anchor.lng]);
  map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
}

// ---------- details modal ----------
async function openDetails(id) {
  const box = $('modalBox');
  $('modal').classList.remove('hidden');
  box.innerHTML = '<p>Loading...</p>';
  try {
    const p = await requestApi(`/properties/${id}`);

    const photos = (p.photos || [])
      .map((src) => `<img src="${esc(src)}" alt="Photo of ${esc(p.title)}">`).join('');
    const phone = String(p.contact_phone).replace(/[^0-9+]/g, '');

    box.innerHTML = `
      <button type="button" class="btn secondary small modal-close" id="closeModal">Close</button>
      <h2>${esc(p.title)}</h2>
      <div class="price">${money(p.rent_amount)} <span class="meta">/ month</span></div>
      <div class="meta">${esc(cap(p.property_type))} &middot; ${p.bedrooms} bed &middot; ${esc(p.location_name)} &middot; ${esc(cap(p.status))}</div>
      ${photos ? `<div class="gallery">${photos}</div>` : ''}
      <p>${esc(p.description)}</p>
      ${p.demo ? '<div class="contact">Sample listing for previewing the finder. Not available to rent.</div>' : `<div class="contact">
        <strong>Contact ${esc(p.landlord_name)} to arrange a viewing</strong><br>
        Phone: <a href="tel:${esc(phone)}">${esc(p.contact_phone)}</a><br>
        Email: <a href="mailto:${esc(encodeURIComponent(p.landlord_email).replace('%40', '@'))}">${esc(p.landlord_email)}</a>
      </div>`}`;
    $('closeModal').addEventListener('click', closeModal);
    $('closeModal').focus();
  } catch (err) {
    box.innerHTML = `<p class="msg error">${esc(err.message)}</p>
      <button type="button" class="btn secondary" id="closeModal">Close</button>`;
    $('closeModal').addEventListener('click', closeModal);
  }
}

function closeModal() { $('modal').classList.add('hidden'); }
$('modal').addEventListener('click', (e) => { if (e.target === $('modal')) closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

if (!confirmingAccount) search();
