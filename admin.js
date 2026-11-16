(async function() {
if (!document.getElementById('admin-app')) return;
// Elements
const loginForm = document.getElementById('login-form');
const adminPanel = document.getElementById('admin-panel');
const loginBtn = document.getElementById('login-btn');
const loginMsg = document.getElementById('login-msg');
const emailInput = document.getElementById('admin-email');
const passwordInput = document.getElementById('admin-password');
const albumName = document.getElementById('album-name');
const albumParent = document.getElementById('album-parent');
const btnCreateAlbum = document.getElementById('btn-create-album');
const btnRefreshAlbums = document.getElementById('btn-refresh-albums');
const btnSaveAll = document.getElementById('btn-save-all');
const albumsList = document.getElementById('albums-list');
const addForm = document.getElementById('add-track-form');
const trackAlbumSelect = document.getElementById('track-album-select');
const btnRefreshTracks = document.getElementById('btn-refresh-tracks');
const adminTracks = document.getElementById('admin-tracks');
const logoutBtn = document.getElementById('logout-btn');
const albumEditModal = document.getElementById('album-edit-modal');
const modalAlbumName = document.getElementById('modal-album-name');
const modalAlbumParent = document.getElementById('modal-album-parent');
const modalSaveBtn = document.getElementById('modal-save');
const modalCancelBtn = document.getElementById('modal-cancel');
// Search elements (if present)
const trackSearchInput = document.getElementById('track-search');
const trackSearchClear = document.getElementById('track-search-clear');
// Dynamic track edit modal
let trackEditModalBackdrop = null;
let trackEditRefs = null;
let trackBeingEdited = null;
// State
let albums = [];
let tracks = [];
let albumBeingEdited = null;
let loggedIn = false;
// Dirty flag
let isDirty = false;
function markDirty() {
isDirty = true;
if (loginMsg) loginMsg.textContent = 'Есть несохранённые изменения';
}
function clearDirty() {
isDirty = false;
if (loginMsg) loginMsg.textContent = '';
}
// Helpers
function escapeHtml(s){ return (s||'').toString().replace(/[&<>'"]/g, c => ({'&':'&','<':'<','>':'>',"'":"'",'"':'"'})[c]); }
function el(tag, attrs = {}, children = []) {
const e = document.createElement(tag);
for (const k in attrs) {
if (k === 'class') e.className = attrs[k];
else if (k === 'text') e.textContent = attrs[k];
else e.setAttribute(k, attrs[k]);
}
(Array.isArray(children) ? children : [children]).forEach(c => {
if (c === null || c === undefined) return;
if (typeof c === 'string') e.appendChild(document.createTextNode(c));
else e.appendChild(c);
});
return e;
}
// === Apply visual changes to Save button ===
(function applySaveButtonVisuals() {
if (!btnSaveAll) return;
let inner = btnSaveAll.querySelector('.inner-text');
if (!inner) {
inner = document.createElement('span');
inner.className = 'inner-text';
btnSaveAll.textContent = '';
btnSaveAll.appendChild(inner);
}
inner.textContent = 'არ დაგავიწყდეს დამახსოვრება';
btnSaveAll.setAttribute('aria-label', 'არ დაგავიწყდეს დამახსოვრება');
btnSaveAll.classList.add('save-btn', 'blinking');
btnSaveAll.setAttribute('type', 'button');
btnSaveAll.addEventListener('click', () => {
btnSaveAll.classList.remove('blinking');
setTimeout(() => btnSaveAll.classList.add('blinking'), 700);
});
})();
// === Load from Firebase (instead of tracks.json) ===
async function loadFromFirebase() {
try {
const tracksSnapshot = await firebase.database().ref('tracks').once('value');
const albumsSnapshot = await firebase.database().ref('albums').once('value');
tracks = tracksSnapshot.val() || [];
albums = albumsSnapshot.val() || [];
return true;
} catch (error) {
console.error('Firebase load error:', error);
return false;
}
}
// === Save to Firebase ===
async function saveToFirebase() {
try {
await firebase.database().ref('tracks').set(tracks);
await firebase.database().ref('albums').set(albums);
return true;
} catch (error) {
console.error('Firebase save error:', error);
return false;
}
}
function downloadJson() {
const data = { albums, tracks };
const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
const url = URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = 'tracks.json';
a.click();
URL.revokeObjectURL(url);
}
// Fetch audio duration from URL (returns seconds or null on failure/timeout)
function fetchAudioDuration(url) {
return new Promise((resolve) => {
  if (!url || !url.trim()) { resolve(null); return; }
  const tmp = new Audio();
  tmp.preload = 'metadata';
  const timeout = setTimeout(() => { tmp.src = ''; resolve(null); }, 10000);
  tmp.addEventListener('loadedmetadata', () => {
    clearTimeout(timeout);
    const dur = isFinite(tmp.duration) && tmp.duration > 0 ? Math.round(tmp.duration * 10) / 10 : null;
    tmp.src = '';
    resolve(dur);
  }, { once: true });
  tmp.addEventListener('error', () => { clearTimeout(timeout); tmp.src = ''; resolve(null); }, { once: true });
  tmp.src = url;
});
}
function getDescendantIds(rootId) {
const map = {};
albums.forEach(a => { map[a.id] = { ...a, children: [] }; });
albums.forEach(a => {
if (a.parentId && map[a.parentId]) {
map[a.parentId].children.push(map[a.id]);
}
});
const result = [];
function dfs(node) {
if (!node) return;
node.children.forEach(child => {
result.push(child.id);
dfs(child);
});
}
if (map[rootId]) dfs(map[rootId]);
return result;
}
function fillAlbumSelects() {
if (albumParent) {
albumParent.innerHTML = '';
albumParent.appendChild(el('option', { value: '' }, '— მთავარი ალბომი —'));
albums.slice().sort((x, y) => (x.name || '').localeCompare(y.name || '')).forEach(a => albumParent.appendChild(el('option', { value: a.id }, a.name)));
}
if (trackAlbumSelect) {
trackAlbumSelect.innerHTML = '';
trackAlbumSelect.appendChild(el('option', { value: '' }, '— ალბომის გარეშე —'));
albums.slice().sort((x, y) => (x.name || '').localeCompare(y.name || '')).forEach(a => trackAlbumSelect.appendChild(el('option', { value: a.id }, a.name)));
}
if (trackEditRefs && trackEditRefs.album) {
trackEditRefs.album.innerHTML = '';
trackEditRefs.album.appendChild(el('option', { value: '' }, '— ალბომის გარეშე —'));
albums.slice().sort((x, y) => (x.name || '').localeCompare(y.name || '')).forEach(a => trackEditRefs.album.appendChild(el('option', { value: a.id }, a.name)));
}
}
function renderAlbumsList() {
if (!albumsList) return;
albumsList.innerHTML = '';
albums.forEach(a => {
const item = el('div', { class: 'item' });
const meta = el('div', { class: 'meta' }, [
el('strong', {}, escapeHtml(a.name)),
el('div', { class: 'muted' }, `id: ${a.id} • parent: ${a.parentId || '—'}`)
]);
const actions = el('div', {});
const btnEdit = el('button', {}, 'Edit');
const btnDelete = el('button', {}, 'Delete');
actions.appendChild(btnEdit);
actions.appendChild(btnDelete);
btnEdit.addEventListener('click', () => {
albumBeingEdited = a;
modalAlbumName.value = a.name || '';
const descendants = getDescendantIds(a.id);
const exclude = new Set([a.id, ...descendants]);
modalAlbumParent.innerHTML = '';
modalAlbumParent.appendChild(el('option', { value: '' }, '— მთავარი ალბომი —'));
albums.filter(al => !exclude.has(al.id)).slice().sort((x, y) => (x.name || '').localeCompare(y.name || '')).forEach(al => modalAlbumParent.appendChild(el('option', { value: al.id }, al.name)));
modalAlbumParent.value = a.parentId || '';
albumEditModal.style.display = 'flex';
albumEditModal.classList.remove('hidden');
albumEditModal.setAttribute('aria-hidden', 'false');
setTimeout(() => { try { modalAlbumName.focus(); } catch (e) {} }, 0);
});
btnDelete.addEventListener('click', () => {
if (!confirm('Delete album?')) return;
albums = albums.filter(x => x.id !== a.id);
albums = albums.map(x => {
if (x.parentId === a.id) return { ...x, parentId: null };
return x;
});
renderAlbumsList();
fillAlbumSelects();
markDirty();
});
item.appendChild(meta);
item.appendChild(actions);
albumsList.appendChild(item);
});
}
if (modalSaveBtn) {
modalSaveBtn.addEventListener('click', () => {
if (!albumBeingEdited) return;
const newName = (modalAlbumName.value || '').trim();
const newParent = modalAlbumParent.value || null;
if (!newName) return alert('Введите название альбома');
if (newParent === albumBeingEdited.id) return alert('Нельзя назначить самого себя родителем');
const duplicate = albums.find(a =>
a.id !== albumBeingEdited.id &&
a.name === newName &&
((a.parentId || null) === (newParent || null))
);
if (duplicate) {
alert('Альбом с таким именем уже существует в выбранном разделе');
return;
}
albumBeingEdited.name = newName;
albumBeingEdited.parentId = newParent;
renderAlbumsList();
fillAlbumSelects();
markDirty();
albumEditModal.style.display = 'none';
albumEditModal.classList.add('hidden');
albumEditModal.setAttribute('aria-hidden', 'true');
albumBeingEdited = null;
});
}
if (modalCancelBtn) {
modalCancelBtn.addEventListener('click', () => {
albumEditModal.style.display = 'none';
albumEditModal.classList.add('hidden');
albumEditModal.setAttribute('aria-hidden', 'true');
albumBeingEdited = null;
});
}
if (albumEditModal) {
albumEditModal.addEventListener('click', (e) => { if (e.target === albumEditModal) {
albumEditModal.style.display = 'none';
albumEditModal.classList.add('hidden');
albumEditModal.setAttribute('aria-hidden', 'true');
albumBeingEdited = null;
}});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') {
albumEditModal.style.display = 'none';
albumEditModal.classList.add('hidden');
albumEditModal.setAttribute('aria-hidden', 'true');
albumBeingEdited = null;
}});
}
function ensureTrackEditModal() {
if (trackEditModalBackdrop) return;
trackEditModalBackdrop = el('div', { class: 'modal-backdrop hidden', id: 'track-edit-dynamic' });
const modal = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, [
el('h3', {}, 'Edit track'),
el('label', {}, 'Title'),
(trackEditRefs = trackEditRefs || {}).title = el('input', { type: 'text' }),
el('label', {}, 'Artist'),
(trackEditRefs.artist = el('input', { type: 'text' })),
el('label', {}, 'Lyrics'),
(trackEditRefs.lyrics = el('textarea', {})),
el('label', {}, 'Notes (admin only)'),
(trackEditRefs.notes = el('textarea', {})),
el('label', {}, 'Album'),
(trackEditRefs.album = el('select', {})),
el('label', {}, 'Audio URL'),
(trackEditRefs.audioUrl = el('input', { type: 'text' })),
el('label', {}, 'Cover URL'),
(trackEditRefs.coverUrl = el('input', { type: 'text' })),
el('div', { class: 'actions' }, [
(trackEditRefs.cancelBtn = el('button', { type: 'button' }, 'Cancel')),
(trackEditRefs.saveBtn = el('button', { type: 'button' }, 'Save'))
])
]);
trackEditModalBackdrop.appendChild(modal);
document.body.appendChild(trackEditModalBackdrop);
trackEditModalBackdrop.addEventListener('click', (e) => {
if (e.target === trackEditModalBackdrop) closeTrackEditModal();
});
document.addEventListener('keydown', (e) => {
if (e.key === 'Escape' && !trackEditModalBackdrop.classList.contains('hidden')) {
closeTrackEditModal();
}
});
trackEditRefs.cancelBtn.addEventListener('click', closeTrackEditModal);
trackEditRefs.saveBtn.addEventListener('click', async () => {
if (!trackBeingEdited) return;
const newTitle = (trackEditRefs.title.value || '').trim();
if (!newTitle) return alert('Введите Title');
const newAudioUrl = (trackEditRefs.audioUrl.value || '').trim();
// Re-fetch duration only if audioUrl actually changed
if (newAudioUrl !== (trackBeingEdited.audioUrl || '')) {
  trackEditRefs.saveBtn.disabled = true;
  trackEditRefs.saveBtn.textContent = '⏳ ხანგრძლივობა...';
  const dur = await fetchAudioDuration(newAudioUrl);
  if (dur) trackBeingEdited.duration = dur;
  else delete trackBeingEdited.duration;
  trackEditRefs.saveBtn.disabled = false;
  trackEditRefs.saveBtn.textContent = 'Save';
}
trackBeingEdited.title = newTitle;
trackBeingEdited.artist = (trackEditRefs.artist.value || '').trim();
trackBeingEdited.lyrics = (trackEditRefs.lyrics.value || '').toString();
trackBeingEdited.notes = (trackEditRefs.notes.value || '').toString();
trackBeingEdited.albumId = trackEditRefs.album.value || '';
trackBeingEdited.audioUrl = newAudioUrl;
trackBeingEdited.coverUrl = (trackEditRefs.coverUrl.value || '').trim();
markDirty();
renderTracks(trackSearchInput ? trackSearchInput.value : '');
closeTrackEditModal();
});
}
function openTrackEditModal(track) {
ensureTrackEditModal();
trackBeingEdited = track;
fillAlbumSelects();
trackEditRefs.title.value = track.title || '';
trackEditRefs.artist.value = track.artist || '';
trackEditRefs.lyrics.value = track.lyrics || '';
trackEditRefs.notes.value = track.notes || '';
trackEditRefs.album.value = track.albumId || '';
trackEditRefs.audioUrl.value = track.audioUrl || '';
trackEditRefs.coverUrl.value = track.coverUrl || '';
trackEditModalBackdrop.classList.remove('hidden');
trackEditModalBackdrop.setAttribute('aria-hidden', 'false');
setTimeout(() => { try { trackEditRefs.title.focus(); } catch(e){} }, 0);
}
function closeTrackEditModal() {
if (!trackEditModalBackdrop) return;
trackEditModalBackdrop.classList.add('hidden');
trackEditModalBackdrop.setAttribute('aria-hidden', 'true');
trackBeingEdited = null;
}
if (btnCreateAlbum) {
btnCreateAlbum.addEventListener('click', () => {
const name = (albumName.value || '').trim();
if (!name) return alert('Введите название альбома');
const parentId = albumParent.value || null;
const id = Date.now().toString();
const duplicate = albums.find(a => a.name === name && ((a.parentId || null) === (parentId || null)));
if (duplicate) {
alert('Альбом с таким именем уже существует в этом разделе');
return;
}
albums.push({ id, name, parentId });
albumName.value = '';
albumParent.value = '';
renderAlbumsList();
fillAlbumSelects();
markDirty();
});
}
if (addForm) {
addForm.addEventListener('submit', async (e) => {
e.preventDefault();
const form = e.currentTarget;
const title = form.elements['title'].value || 'Untitled';
const artist = form.elements['artist'].value || '';
const lyrics = form.elements['lyrics'].value || '';
const notes = form.elements['notes'] ? form.elements['notes'].value : '';
const albumId = form.elements['album'] ? form.elements['album'].value : '';
const audioUrl = form.elements['audioUrl'] ? form.elements['audioUrl'].value.trim() : '';
const coverUrl = form.elements['coverUrl'] ? form.elements['coverUrl'].value.trim() : '';
const id = Date.now().toString();
const submitBtn = form.querySelector('[type="submit"]');
// Auto-fetch duration if audioUrl provided
let duration = null;
if (audioUrl) {
  if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = '⏳ ხანგრძლივობა...'; }
  duration = await fetchAudioDuration(audioUrl);
  if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '+ ტრეკის დამატება'; }
}
const track = { id, title, artist, lyrics, notes, albumId, audioUrl, coverUrl, hidden: false };
if (duration) track.duration = duration;
tracks.push(track);
form.reset();
renderTracks(trackSearchInput ? trackSearchInput.value : '');
markDirty();
});
}
function renderTracks(query = '') {
if (!adminTracks) return;
adminTracks.innerHTML = '';
if (!tracks.length) {
adminTracks.innerHTML = '<div class="muted">No tracks</div>';
return;
}
const q = (query || '').toString().trim().toLowerCase();
const albumNameById = id => (albums.find(a => a.id === id) || {}).name || '';
const filtered = q ? tracks.filter(t => {
const title = (t.title || '').toString().toLowerCase();
const artist = (t.artist || '').toString().toLowerCase();
const albumNameStr = albumNameById(t.albumId).toString().toLowerCase();
return title.includes(q) || artist.includes(q) || albumNameStr.includes(q);
}) : tracks;
if (!filtered.length) {
adminTracks.innerHTML = '<div class="muted">No tracks match your search</div>';
return;
}
filtered.forEach(t => {
const item = el('div', { class: 'item' });
const albumNameForTrack = albumNameById(t.albumId) || '(no album)';
const meta = el('div', { class: 'meta' }, [
el('strong', {}, escapeHtml(t.title || 'Untitled')),
el('div', { class: 'muted' }, escapeHtml(t.artist || '')),
el('div', { class: 'muted' }, `album: ${escapeHtml(albumNameForTrack)}`),
t.hidden ? el('div', { class: 'muted', style: 'color: #ff7a66;' }, '⚠ დამალულია') : null
]);
const actions = el('div', {});
const btnEdit = el('button', {}, 'Edit');
const btnDelete = el('button', {}, 'Delete');
// --- Hide/Show button ---
const btnHide = el('button', {}, t.hidden ? 'გამოჩენა' : 'დამალე');
btnHide.style.marginRight = '6px';
btnHide.addEventListener('click', () => {
t.hidden = !t.hidden;
markDirty();
renderTracks(trackSearchInput ? trackSearchInput.value : '');
});
actions.appendChild(btnHide);
// ------------------------
actions.appendChild(btnEdit);
actions.appendChild(btnDelete);
btnEdit.addEventListener('click', () => {
openTrackEditModal(t);
});
btnDelete.addEventListener('click', () => {
if (!confirm('Delete track?')) return;
tracks = tracks.filter(x => x.id !== t.id);
renderTracks(trackSearchInput ? trackSearchInput.value : '');
markDirty();
});
item.appendChild(meta);
item.appendChild(actions);
adminTracks.appendChild(item);
});
}
if (btnRefreshAlbums) {
btnRefreshAlbums.addEventListener('click', () => {
if (loggedIn) {
renderAlbumsList();
fillAlbumSelects();
} else {
alert('Сначала войдите');
}
});
}
if (btnRefreshTracks) {
btnRefreshTracks.addEventListener('click', () => {
if (loggedIn) {
renderTracks(trackSearchInput ? trackSearchInput.value : '');
} else {
alert('Сначала войдите');
}
});
}
if (btnSaveAll) {
btnSaveAll.addEventListener('click', async () => {
if (!isDirty) {
alert('Нет несохранённых изменений');
return;
}
const originalText = btnSaveAll.querySelector('.inner-text').textContent;
btnSaveAll.querySelector('.inner-text').textContent = 'იხსნება...';
btnSaveAll.disabled = true;
const success = await saveToFirebase();
if (success) {
clearDirty();
alert('✓ ცვლილებები შენახულია!');
downloadJson();
} else {
alert('✗ შეცდომა შენახვისას');
}
btnSaveAll.querySelector('.inner-text').textContent = originalText;
btnSaveAll.disabled = false;
});
}
async function tryLogin() {
const email = (emailInput.value || '').toString().trim();
const password = (passwordInput.value || '').toString();
if (!email || !password) {
loginMsg.textContent = 'შეიყვანეთ ელ-ფოსტა და პაროლი';
return;
}
loginBtn.disabled = true;
loginMsg.textContent = 'იტვირთება...';
try {
const userCred = await firebase.auth().signInWithEmailAndPassword(email, password);
loggedIn = true;
loginForm.classList.add('hidden');
adminPanel.classList.remove('hidden');
emailInput.value = '';
passwordInput.value = '';
loginMsg.textContent = '';
// Load from Firebase
await loadFromFirebase();
renderAlbumsList();
renderTracks(trackSearchInput ? trackSearchInput.value : '');
fillAlbumSelects();
clearDirty();
} catch (err) {
console.error('Login error:', err);
loginMsg.textContent = 'შეცდომა: ' + (err.message || 'პაროლი არასწორია');
setTimeout(() => { loginMsg.textContent = ''; }, 4000);
} finally {
loginBtn.disabled = false;
}
}
if (loginBtn) {
loginBtn.addEventListener('click', tryLogin);
}
if (emailInput) {
emailInput.addEventListener('keydown', (e) => {
if (e.key === 'Enter') {
e.preventDefault();
tryLogin();
}
});
}
if (passwordInput) {
passwordInput.addEventListener('keydown', (e) => {
if (e.key === 'Enter') {
e.preventDefault();
tryLogin();
}
});
}
if (logoutBtn) {
logoutBtn.addEventListener('click', async () => {
try {
await firebase.auth().signOut();
loggedIn = false;
adminPanel.classList.add('hidden');
loginForm.classList.remove('hidden');
emailInput.value = '';
passwordInput.value = '';
} catch (err) {
console.error('Logout error:', err);
}
});
}
// Auto-login if already authenticated
firebase.auth().onAuthStateChanged((user) => {
if (user) {
loggedIn = true;
loginForm.classList.add('hidden');
adminPanel.classList.remove('hidden');
loginMsg.textContent = '';
loadFromFirebase().then(() => {
renderAlbumsList();
renderTracks(trackSearchInput ? trackSearchInput.value : '');
fillAlbumSelects();
clearDirty();
}).catch(err => console.error('Load error:', err));
} else {
loggedIn = false;
adminPanel.classList.add('hidden');
loginForm.classList.remove('hidden');
}
});
function debounce(fn, wait) {
let t = null;
return function(...args) {
clearTimeout(t);
t = setTimeout(() => fn.apply(this, args), wait);
};
}
if (trackSearchInput) {
const onSearch = debounce(() => {
const q = trackSearchInput.value || '';
renderTracks(q);
}, 200);
trackSearchInput.addEventListener('input', onSearch);
if (trackSearchClear) {
trackSearchClear.addEventListener('click', () => {
trackSearchInput.value = '';
renderTracks('');
trackSearchInput.focus();
});
}
}
document.addEventListener('DOMContentLoaded', () => {
adminPanel.classList.add('hidden');
loginForm.classList.remove('hidden');
});
})();