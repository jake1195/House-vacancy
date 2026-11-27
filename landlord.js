// Landlord portal: register, sign in, add listings, manage status and rent.

import { AuthError, getUser, handleAuthCallback, login, logout, refreshSession, signup } from '@netlify/identity';
import { requestApi } from './api.js';

const $ = (id) => document.getElementById(id);

let user = null;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function setMsg(id, text, kind = '') {
  const el = $(id);
  el.textContent = text;
  el.className = 'msg ' + kind;
}

async function api(path, options = {}) {
  const config = options.body ? { ...options, headers: { 'Content-Type': 'application/json' } } : options;
  try {
    return await requestApi(path, config);
  } catch (error) {
    if (error.status !== 401 || !error.apiError) throw error;
    if (await refreshSession()) {
      try {
        return await requestApi(path, config);
      } catch (retryError) {
        if (retryError.status !== 401 || !retryError.apiError) throw retryError;
      }
    }
    user = null;
    showView();
    setMsg('loginMsg', 'Your session expired. Please sign in again.', 'error');
    throw error;
  }
}

// ---------- view switching ----------
function showView() {
  const signedIn = Boolean(user);
  $('authSection').classList.toggle('hidden', signedIn);
  $('dashSection').classList.toggle('hidden', !signedIn);
  if (signedIn) {
    $('welcome').textContent = user.name ? `Welcome, ${user.name}` : 'Your listings';
    loadMyListings();
    initPickMap();
  } else {
    $('myListings').replaceChildren();
    $('listingForm').reset();
    clearPickedLocation();
    setMsg('listingMsg', '');
    setMsg('myMsg', '');
  }
}

function authMessage(error) {
  if (error instanceof AuthError) {
    if (error.status === 401) return 'Check your email and password and make sure you confirmed your account.';
    if (error.status === 429) return 'Too many attempts. Please wait a moment and try again.';
    if (error.status && error.status < 500 && error.status !== 404) return error.message;
  }
  return 'Account service is unavailable. Please try again shortly.';
}

// ---------- register / login / logout ----------
$('registerForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = e.submitter;
  button.disabled = true;
  setMsg('registerMsg', 'Creating account...');
  try {
    await signup($('regEmail').value.trim(), $('regPassword').value, {
      full_name: $('regName').value.trim(),
    });
    user = await getUser();
    $('registerForm').reset();
    if (user) showView();
    else setMsg('registerMsg', 'Check your email for a confirmation link, then sign in here.', 'ok');
  } catch (err) {
    setMsg('registerMsg', authMessage(err), 'error');
  } finally {
    button.disabled = false;
  }
});

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = e.submitter;
  button.disabled = true;
  setMsg('loginMsg', 'Signing in...');
  try {
    user = await login($('loginEmail').value.trim(), $('loginPassword').value);
    $('loginForm').reset();
    setMsg('loginMsg', '');
    setMsg('registerMsg', '');
    showView();
  } catch (err) {
    setMsg('loginMsg', authMessage(err), 'error');
  } finally {
    button.disabled = false;
  }
});

$('btnLogout').addEventListener('click', async () => {
  try {
    await logout();
    user = null;
    showView();
  } catch (err) {
    setMsg('myMsg', authMessage(err), 'error');
  }
});

// ---------- location picker map ----------
let pickMap = null;
let pickMarker = null;
let picked = null;

function clearPickedLocation() {
  $('coordText').textContent = 'No location picked yet.';
  if (pickMarker) { pickMap.removeLayer(pickMarker); pickMarker = null; }
  picked = null;
}

function initPickMap() {
  if (pickMap) { setTimeout(() => pickMap.invalidateSize(), 0); return; }
  pickMap = L.map('pickMap').setView([-1.2921, 36.8219], 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(pickMap);
  pickMap.on('click', (e) => {
    picked = { lat: e.latlng.lat, lng: e.latlng.lng };
    if (pickMarker) pickMarker.setLatLng(e.latlng);
    else pickMarker = L.marker(e.latlng).addTo(pickMap);
    $('coordText').textContent = `Location picked (${picked.lat.toFixed(5)}, ${picked.lng.toFixed(5)}).`;
  });
}

// ---------- photos: resize in the browser and send as JPEG ----------
function fileToJpeg(file, maxSide = 1024) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`${file.name} is not a valid image.`)); };
    img.src = url;
  });
}

// ---------- add listing ----------
$('listingForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!picked) return setMsg('listingMsg', 'Click the map to pick the house location.', 'error');

  const files = Array.from($('photos').files);
  if (files.length > 5) return setMsg('listingMsg', 'Choose at most 5 photos.', 'error');

  $('btnSave').disabled = true;
  setMsg('listingMsg', 'Publishing...');
  try {
    const photos = await Promise.all(files.map((f) => fileToJpeg(f)));
    await api('/properties', {
      method: 'POST',
      body: JSON.stringify({
        title: $('title').value,
        description: $('description').value,
        rent_amount: Number($('rent').value),
        bedrooms: Number($('bedrooms').value),
        property_type: $('ptype').value,
        contact_phone: $('phone').value,
        location_name: $('locationName').value,
        latitude: picked.lat,
        longitude: picked.lng,
        photos,
      }),
    });
    setMsg('listingMsg', 'Listing published.', 'ok');
    $('listingForm').reset();
    clearPickedLocation();
    setMsg('myMsg', '');
    loadMyListings();
  } catch (err) {
    setMsg('listingMsg', err.message, 'error');
  } finally {
    $('btnSave').disabled = false;
  }
});

// ---------- my listings ----------
async function loadMyListings() {
  const body = $('myListings');
  const owner = user;
  try {
    const data = await api('/my/properties');
    if (user !== owner) return;
    if (data.properties.length === 0) {
      body.innerHTML = '<tr><td colspan="4" class="hint">You have no listings yet. Add your first vacant house above.</td></tr>';
      return;
    }
    body.innerHTML = '';
    for (const p of data.properties) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${esc(p.title)}<div class="meta">${esc(p.location_name)}</div></td>
        <td>KSh ${Number(p.rent_amount).toLocaleString()}</td>
        <td>
          <select aria-label="Status for ${esc(p.title)}">
            ${['available', 'unavailable', 'rented']
              .map((s) => `<option value="${s}" ${p.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </td>
        <td><button type="button" class="btn secondary small">Change rent</button></td>`;

      tr.querySelector('select').addEventListener('change', (ev) => updateListing(p.id, { status: ev.target.value }));
      tr.querySelector('button').addEventListener('click', () => {
        const value = prompt('New monthly rent (KSh):', p.rent_amount);
        if (value !== null) updateListing(p.id, { rent_amount: Number(value) });
      });
      body.appendChild(tr);
    }
  } catch (err) {
    if (user === owner) setMsg('myMsg', err.message, 'error');
  }
}

async function updateListing(id, fields) {
  try {
    await api(`/properties/${id}`, { method: 'PUT', body: JSON.stringify(fields) });
    setMsg('myMsg', 'Listing updated.', 'ok');
  } catch (err) {
    setMsg('myMsg', err.message, 'error');
  }
  loadMyListings();
}

async function start() {
  localStorage.removeItem('token');
  localStorage.removeItem('userName');
  try {
    if (new URLSearchParams(location.hash.slice(1)).has('confirmation_token')) await handleAuthCallback();
    user = await getUser();
  } catch (err) {
    setMsg('loginMsg', authMessage(err), 'error');
  }
  showView();
}

start();
