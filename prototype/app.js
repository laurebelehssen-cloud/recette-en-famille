const FRIDGE_CORE_INGREDIENTS = [
  { key: 'chocolat_noir', label: 'Chocolat noir', icon: '🍫' },
  { key: 'beurre', label: 'Beurre', icon: '🧈' },
  { key: 'farine', label: 'Farine', icon: '🌾' },
  { key: 'sucre', label: 'Sucre', icon: '🍚' },
  { key: 'sucre_glace', label: 'Sucre glace', icon: '🍬' },
  { key: 'lait', label: 'Lait', icon: '🥛' },
  { key: 'creme_liquide', label: 'Crème liquide', icon: '🥛' },
  { key: 'poudre_amande', label: 'Poudre d’amande', icon: '🌰' },
  { key: 'poudre_noisette', label: 'Poudre de noisettes', icon: '🌰' },
  { key: 'praline', label: 'Praliné / choco praliné', icon: '🍫' },
  { key: 'mascarpone', label: 'Mascarpone', icon: '🧀' },
  { key: 'levure', label: 'Levure chimique', icon: '✨' },
  { key: 'vanille', label: 'Vanille', icon: '🌿' },
  { key: 'rhum', label: 'Rhum', icon: '🥃' },
  { key: 'cacao', label: 'Cacao en poudre', icon: '🍫' },
  { key: 'poire', label: 'Poires', icon: '🍐' },
  { key: 'fruits', label: 'Fruits (pommes, fraises...)', icon: '🍎' },
  { key: 'pate_brisee', label: 'Pâte brisée', icon: '🥧' },
  { key: 'biscuits_cuillere', label: 'Biscuits à la cuillère', icon: '🍪' },
  { key: 'gavottes', label: 'Crêpes dentelles', icon: '🧇' },
  { key: 'lait_concentre', label: 'Lait concentré sucré', icon: '🥛' },
  { key: 'beurre_cacahuete', label: 'Beurre de cacahuètes', icon: '🥜' },
  { key: 'crevettes', label: 'Crevettes', icon: '🍤' },
  { key: 'pomme_de_terre', label: 'Pommes de terre', icon: '🥔' },
  { key: 'carotte', label: 'Carottes', icon: '🥕' },
  { key: 'oignon', label: 'Oignon', icon: '🧅' },
  { key: 'poireau', label: 'Poireau', icon: '🥬' },
  { key: 'navet', label: 'Navet', icon: '🥬' },
  { key: 'confit_canard', label: 'Confit de canard', icon: '🦆' },
  { key: 'ail', label: 'Ail', icon: '🧄' },
  { key: 'persil', label: 'Persil', icon: '🌿' }
];

const PANTRY_BASICS = new Set(['sel', 'eau', 'huile']);

let state = {
  activeProfileId: 'laure',
  labels: [],
  profiles: [],
  notifications: [],
  recipes: []
};

let ui = {
  tab: 'my-book', // 'my-book' | 'family-lib' | 'by-eggs' | 'fridge' | 'ingredients' | 'import'
  category: 'Tous',
  labelFilter: 'all',
  search: '',
  authorFilter: 'all',
  eggsQuery: 2,
  eggsCat: 'Tous',
  eggsIncludeScaled: true,
  fridgeCat: 'Tous',
  fridgeEggs: 3,
  fridgeSelected: new Set(['chocolat_noir', 'beurre', 'farine', 'sucre', 'lait']),
  fridgeCustom: [],
  ingSearch: '',
  ingVariantsOnly: false,
  activeRecipeId: null,
  scaleFactor: 1,
  editMode: false,
  editDirty: false,
  pendingEditExit: null,
  shareRecipeId: null,
  newProfileEmoji: '🍰'
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
}

function formatDuration(mins) {
  if (!mins || mins <= 0) return '—';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

function formatQty(qty) {
  if (qty === null || qty === undefined || Number.isNaN(qty)) return '';
  const rounded = Math.round(qty * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',');
}

function activeProfile() {
  return state.profiles.find((p) => p.id === state.activeProfileId) || state.profiles[0];
}

function profileById(id) {
  return state.profiles.find((p) => p.id === id) || { name: 'Famille', avatar: '👤', color: '#888' };
}

function avatarHTML(profile, sizePx = 20) {
  if (profile && profile.avatarImg) {
    return `<img class="avatar-img" src="${esc(profile.avatarImg)}" alt="${esc(profile.name)}" style="width:${sizePx}px;height:${sizePx}px;" />`;
  }
  return `<span>${esc(profile?.avatar || '👤')}</span>`;
}

function getStoredPin() {
  return localStorage.getItem('familyPin') || '';
}

const OFFLINE_STATE_KEY = 'recettesOfflineState';
const OFFLINE_AT_KEY = 'recettesOfflineAt';
const APP_CACHE_NAME = 'recettes-famille-v6';
let _offlineRetryTimer = null;
let _offlineProbing = false;

function hideAppSplash() {
  const splash = $('#appSplash');
  if (!splash || splash.dataset.dismissed === '1') return;
  splash.dataset.dismissed = '1';
  splash.classList.add('is-hidden');
  setTimeout(() => {
    if (splash && splash.parentNode) splash.remove();
  }, 400);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function stopOfflineAutoRetry() {
  if (_offlineRetryTimer) {
    clearInterval(_offlineRetryTimer);
    _offlineRetryTimer = null;
  }
}

function startOfflineAutoRetry() {
  if (_offlineRetryTimer) return;
  _offlineRetryTimer = setInterval(async () => {
    if (!navigator.onLine || _offlineProbing) return;
    _offlineProbing = true;
    try {
      const probe = await fetchWithTimeout('/api/auth/status', { cache: 'no-store' }, 4000);
      if (probe.ok) {
        stopOfflineAutoRetry();
        await fetchState(true);
      }
    } catch (_) {
      // Toujours indisponible : on reste en mode hors ligne sans gêner l'utilisateur.
    } finally {
      _offlineProbing = false;
    }
  }, 15000);
}

function saveOfflineCache(data) {
  try {
    localStorage.setItem(OFFLINE_STATE_KEY, JSON.stringify(data));
    localStorage.setItem(OFFLINE_AT_KEY, new Date().toISOString());
  } catch (_) {}
}

function loadOfflineCache() {
  try {
    const raw = localStorage.getItem(OFFLINE_STATE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function setOfflineBanner(isOffline, serverDown = false) {
  let banner = $('#offlineBanner');
  if (!isOffline) {
    stopOfflineAutoRetry();
    if (banner) banner.remove();
    return;
  }
  startOfflineAutoRetry();
  const iso = localStorage.getItem(OFFLINE_AT_KEY);
  const when = iso
    ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : 'précédemment';
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'offlineBanner';
    banner.style.cssText = 'background:#fef4e2;border-bottom:1px solid #f0ddb2;color:#8a5309;padding:0.5rem 1rem;text-align:center;font-size:0.84rem;font-weight:600;display:flex;align-items:center;justify-content:center;gap:0.75rem;flex-wrap:wrap;';
    const header = document.querySelector('.topbar');
    if (header && header.parentNode) header.parentNode.insertBefore(banner, header.nextSibling);
  }
  const msg = serverDown
    ? `🛠️ Serveur momentanément indisponible — mode hors ligne (reconnexion auto… • sauvegarde du ${esc(when)})`
    : `📡 Mode hors ligne — dernière version enregistrée le ${esc(when)}`;
  banner.innerHTML = `<span>${msg}</span><button type="button" id="offlineRetryBtn" class="btn-secondary" style="padding:0.2rem 0.65rem;font-size:0.78rem;">Réessayer</button>`;
  const retryBtn = $('#offlineRetryBtn');
  if (retryBtn) retryBtn.onclick = () => fetchState(true);
}

async function apiFetch(url, options = {}, timeoutMs = 8000) {
  const headers = { ...(options.headers || {}) };
  const pin = getStoredPin();
  if (pin) headers['X-Family-Pin'] = pin;
  const res = await fetchWithTimeout(url, { ...options, headers }, timeoutMs);
  if (res.status === 401) {
    $('#pinLockModal').classList.remove('hidden');
    hideAppSplash();
    const err = new Error('Code familial requis');
    err.isAuth = true;
    throw err;
  }
  return res;
}

function applyOfflineFallback(serverDown = false) {
  const cached = loadOfflineCache();
  if (cached && Array.isArray(cached.recipes)) {
    state = cached;
    setOfflineBanner(true, serverDown);
    renderAll();
  } else {
    setOfflineBanner(true, serverDown);
  }
  hideAppSplash();
}

async function fetchState(notifyOnSync = false) {
  if (!navigator.onLine) {
    applyOfflineFallback(false);
    return;
  }
  try {
    const authRes = await fetchWithTimeout('/api/auth/status', { cache: 'no-store' }, 5000);
    if (!authRes.ok) throw new Error('Serveur inaccessible');
    const auth = await authRes.json();
    if (auth.pinEnabled && !getStoredPin()) {
      stopOfflineAutoRetry();
      $('#pinLockModal').classList.remove('hidden');
      hideAppSplash();
      return;
    }
    const res = await apiFetch('/api/state', { cache: 'no-store' }, 7000);
    if (!res.ok) throw new Error('Erreur de chargement');
    state = await res.json();
    saveOfflineCache(state);
    setOfflineBanner(false);
    renderAll();
    hideAppSplash();

    if (notifyOnSync) {
      showToast('✅ Connexion retrouvée — recettes synchronisées !');
    }

    const targetRecipe = new URLSearchParams(window.location.search).get('recipe');
    if (targetRecipe && state.recipes.some((r) => r.id === targetRecipe)) {
      openRecipeModal(targetRecipe, 1, false);
    }
  } catch (err) {
    if (err && err.isAuth) return;
    applyOfflineFallback(navigator.onLine);
  }
}

async function saveAllForOffline() {
  if (!state.recipes || !state.recipes.length) {
    showToast('Aucune recette à enregistrer pour le moment.');
    return;
  }
  saveOfflineCache(state);
  let cachedPhotos = 0;
  if ('caches' in window) {
    try {
      const cache = await caches.open(APP_CACHE_NAME);
      const urls = new Set();
      for (const r of state.recipes) {
        if (r.photo) urls.add(r.photo);
      }
      for (const p of state.profiles) {
        if (p.avatarImg) urls.add(p.avatarImg);
      }
      showToast(`⏳ Enregistrement hors ligne (${urls.size} photos)...`);
      await Promise.all([...urls].map(async (u) => {
        try {
          const resp = await fetch(u, { mode: u.startsWith('http') ? 'cors' : 'same-origin' });
          if (resp && (resp.ok || resp.type === 'opaque')) {
            await cache.put(u, resp.clone());
            cachedPhotos += 1;
          }
        } catch (_) {}
      }));
    } catch (_) {}
  }
  showToast(`✅ ${state.recipes.length} recettes et ${cachedPhotos} photos enregistrées hors ligne !`);
  renderRecipesView();
}

window.addEventListener('offline', () => {
  setOfflineBanner(true, false);
});

async function persistState() {
  saveOfflineCache(state);
  try {
    await apiFetch('/api/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state)
    });
    setOfflineBanner(false);
  } catch (err) {
    if (err && err.isAuth) throw err;
    setOfflineBanner(true, navigator.onLine);
    showToast('📡 Hors ligne : modification gardée localement, mais pas encore envoyée au serveur.');
  }
}

window.addEventListener('online', () => {
  fetchState(true);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && navigator.onLine && $('#offlineBanner')) {
    fetchState(true);
  }
});

function renderAll() {
  renderTopbar();
  renderViews();
}

function renderTopbar() {
  const prof = activeProfile();
  const avatarBtn = $('#editProfileAvatarBtn');
  if (avatarBtn && prof) {
    avatarBtn.innerHTML = avatarHTML(prof, 28);
  }

  const sel = $('#profileSelect');
  sel.innerHTML = state.profiles
    .map((p) => `<option value="${esc(p.id)}" ${p.id === state.activeProfileId ? 'selected' : ''}>${esc(p.avatar)} ${esc(p.name)}</option>`)
    .join('');

  const unread = state.notifications.filter((n) => n.toProfileId === state.activeProfileId && !n.read).length;
  const badge = $('#notifBadge');
  badge.textContent = unread;
  badge.classList.toggle('hidden', unread === 0);

  const authorSel = $('#authorFilter');
  const currentVal = ui.authorFilter;
  authorSel.innerHTML = `<option value="all">Toute la famille</option>` +
    state.profiles.map((p) => `<option value="${esc(p.id)}">${esc(p.avatar)} ${esc(p.name)}</option>`).join('');
  authorSel.value = currentVal;
}

function renderViews() {
  const isList = ui.tab === 'my-book' || ui.tab === 'family-lib';
  $('#view-recipes').classList.toggle('hidden', !isList);
  $('#view-eggs').classList.toggle('hidden', ui.tab !== 'by-eggs');
  $('#view-fridge').classList.toggle('hidden', ui.tab !== 'fridge');
  $('#view-ingredients').classList.toggle('hidden', ui.tab !== 'ingredients');
  $('#view-import').classList.toggle('hidden', ui.tab !== 'import');
  if ($('#backupCard')) {
    $('#backupCard').classList.toggle('hidden', state.activeProfileId !== 'laure');
  }

  $$('.nav-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === ui.tab));

  if (isList) renderRecipesView();
  if (ui.tab === 'by-eggs') renderEggsView();
  if (ui.tab === 'fridge') renderFridgeView();
  if (ui.tab === 'ingredients') renderIngredientsView();
}

function renderRecipesView() {
  const prof = activeProfile();
  const isFamily = ui.tab === 'family-lib';
  $('#authorFilter').classList.toggle('hidden', !isFamily);

  const banner = $('#banner-info');
  const offlineAtIso = localStorage.getItem(OFFLINE_AT_KEY);
  const offlineDateTxt = offlineAtIso
    ? new Date(offlineAtIso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '';
  const offlineBtnHtml = `<button type="button" id="saveOfflineBtn" class="btn-secondary" style="padding:0.35rem 0.75rem;font-size:0.8rem;" title="Enregistrer toutes les recettes et photos sur cet appareil">📥 Sauver hors ligne${offlineDateTxt ? ` (${esc(offlineDateTxt)})` : ''}</button>`;

  if (isFamily) {
    banner.innerHTML = `
      <div>
        <strong>👨‍👩‍👧‍👦 Bibliothèque commune de la famille</strong>
        <div class="muted small">Toutes les fiches de Millemont, A&amp;J, Nicole et Laure. Cliquez sur <b>+ Ajouter chez moi</b> pour les copier dans le carnet de <b>${esc(prof.name)}</b>.</div>
      </div>
      <div class="row-gap" style="margin-top:0;align-items:center;">
        <span class="meta-pill">${state.recipes.length} fiches disponibles</span>
        ${offlineBtnHtml}
      </div>
    `;
  } else {
    banner.innerHTML = `
      <div>
        <strong>${avatarHTML(prof, 24)} Carnet de ${esc(prof.name)}</strong>
        <div class="muted small">Vos recettes sélectionnées, rangées par sous-répertoires : Entrées / Apéro, Plats et Desserts.</div>
      </div>
      <div class="row-gap" style="margin-top:0;align-items:center;">
        <span class="meta-pill">${prof.savedIds.length} recettes chez vous</span>
        ${offlineBtnHtml}
      </div>
    `;
  }
  const saveOfflineBtn = $('#saveOfflineBtn');
  if (saveOfflineBtn) saveOfflineBtn.onclick = saveAllForOffline;

  let baseList = isFamily
    ? state.recipes
    : state.recipes.filter((r) => prof.savedIds.includes(r.id));

  if (isFamily && ui.authorFilter !== 'all') {
    baseList = baseList.filter((r) => r.authorId === ui.authorFilter);
  }

  // Folder counts
  $('#count-all').textContent = baseList.length;
  $('#count-entrees').textContent = baseList.filter((r) => r.category === 'Entrées / Apéro').length;
  $('#count-plats').textContent = baseList.filter((r) => r.category === 'Plats').length;
  $('#count-desserts').textContent = baseList.filter((r) => r.category === 'Desserts').length;

  $$('#folderTabs .folder-pill').forEach((b) => b.classList.toggle('active', b.dataset.cat === ui.category));

  let filtered = baseList;
  if (ui.category !== 'Tous') {
    filtered = filtered.filter((r) => r.category === ui.category);
  }
  if (ui.labelFilter !== 'all') {
    filtered = filtered.filter((r) => (r.labels || []).includes(ui.labelFilter));
  }
  if (ui.search.trim()) {
    const q = ui.search.trim().toLowerCase();
    filtered = filtered.filter((r) =>
      r.title.toLowerCase().includes(q) ||
      r.ingredients.some((i) => i.name.toLowerCase().includes(q)) ||
      (r.equipment || []).some((e) => e.toLowerCase().includes(q)) ||
      (r.labels || []).some((l) => l.toLowerCase().includes(q)) ||
      (r.familyNotes || []).some((n) => n.text.toLowerCase().includes(q))
    );
  }

  renderLabelFilterBar(baseList);

  const grid = $('#recipesGrid');
  if (!filtered.length) {
    grid.innerHTML = `<div class="card"><p class="muted">Aucune recette dans ce sous-répertoire pour le moment. Explorez la <b>Bibliothèque Famille</b> ou importez une recette !</p></div>`;
    return;
  }

  grid.innerHTML = filtered.map((r) => recipeCardHTML(r, { showSaveToggle: true })).join('');
}

function renderLabelFilterBar(baseList) {
  const bar = $('#labelFilterBar');
  if (!bar) return;
  const allLabels = state.labels || [];
  const counts = {};
  for (const l of allLabels) {
    counts[l] = baseList.filter((r) => (r.labels || []).includes(l)).length;
  }
  bar.innerHTML = `
    <span class="small muted" style="font-weight:700;">🏷️ Labels :</span>
    <button type="button" class="label-pill ${ui.labelFilter === 'all' ? 'active' : ''}" data-label-filter="all">Tous</button>
    ${allLabels.map((l) => `
      <button type="button" class="label-pill ${ui.labelFilter === l ? 'active' : ''}" data-label-filter="${esc(l)}">
        ${esc(l)} (${counts[l] || 0})
      </button>
    `).join('')}
    <button type="button" class="label-pill-add" id="quickAddLabelBtn">+ Nouveau label</button>
  `;
}

function recipeCardHTML(r, opts = {}) {
  const prof = activeProfile();
  const isSaved = prof.savedIds.includes(r.id);
  const author = profileById(r.authorId);
  const iconsPreview = [...new Set(r.ingredients.slice(0, 6).map((i) => i.icon))].join(' ');
  const eggBadge = r.baseEggs > 0 ? `<span class="meta-pill">🥚 ${r.baseEggs}</span>` : `<span class="meta-pill">🥚 Sans œuf</span>`;
  const restBadge = r.restMinutes > 0 ? `<span class="meta-pill">⏳ Repos ${formatDuration(r.restMinutes)}</span>` : '';
  const cookBadge = r.cookMinutes > 0 ? `<span class="meta-pill">🔥 ${formatDuration(r.cookMinutes)}</span>` : '';
  const notaCount = (r.familyNotes || []).length;
  const notaBadge = notaCount > 0 ? `<span class="meta-pill">💬 ${notaCount}</span>` : '';
  const variantBadge = r.parentId ? `<span class="meta-pill" style="background:#e6f3eb;color:#2f6b47;">🌿 Variante</span>` : '';
  const labelsHtml = (r.labels || []).length
    ? `<div class="card-labels">${r.labels.map((l) => `<span class="tag-chip">🏷️ ${esc(l)}</span>`).join('')}</div>`
    : '';

  return `
    <article class="recipe-card" data-open-recipe="${esc(r.id)}" data-scale="${opts.scale || 1}">
      <div class="card-cover">
        ${r.photo ? `<img src="${esc(r.photo)}" alt="${esc(r.title)}" />` : `<span class="card-emoji">${esc(r.emoji || '🍽️')}</span>`}
        <span class="cat-badge">${esc(r.category)}</span>
        <span class="author-badge" style="display:inline-flex;align-items:center;gap:0.3rem;">${avatarHTML(author, 18)} ${esc(author.name)}</span>
      </div>
      <div class="card-body">
        ${opts.matchBanner || ''}
        <h3 class="card-title">${esc(r.title)}</h3>
        ${labelsHtml}
        <div class="card-meta">
          ${variantBadge}
          ${eggBadge}
          ${cookBadge}
          ${restBadge}
          ${notaBadge}
        </div>
        <div class="card-icons-preview" title="Aperçu des ingrédients">${iconsPreview} <span class="small">(${r.ingredients.length} ingr.)</span></div>
        <div class="card-footer">
          <button type="button" class="btn-secondary btn-sm" data-toggle-save="${esc(r.id)}">
            ${isSaved ? '✓ Chez moi' : '+ Ajouter chez moi'}
          </button>
          <div style="display:flex;align-items:center;gap:0.2rem;">
            <button type="button" class="btn-ghost" data-open-share="${esc(r.id)}" title="Partager par notification">🔔</button>
            ${ui.tab === 'family-lib' ? `<button type="button" class="btn-ghost" data-delete-recipe="${esc(r.id)}" title="Supprimer cette recette" style="color:#b42318;">🗑️</button>` : ''}
          </div>
        </div>
      </div>
    </article>
  `;
}

// BY EGGS MODE
function renderEggsView() {
  $('#eggsTabVal').textContent = ui.eggsQuery;
  $('#eggsIncludeScaled').checked = ui.eggsIncludeScaled;
  $$('#eggsQuickPills .egg-pill').forEach((b) => {
    const val = Number(b.dataset.eggPick);
    b.classList.toggle('active', val === ui.eggsQuery || (val === 5 && ui.eggsQuery >= 5));
  });
  $$('#eggsCatGroup .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.cat === ui.eggsCat));

  let list = state.recipes;
  if (ui.eggsCat !== 'Tous') {
    list = list.filter((r) => r.category === ui.eggsCat);
  }

  const exact = list
    .filter((r) => (r.baseEggs || 0) <= ui.eggsQuery)
    .sort((a, b) => (a.baseEggs || 0) - (b.baseEggs || 0));

  const scaled = ui.eggsQuery > 0 && ui.eggsIncludeScaled
    ? list
        .filter((r) => (r.baseEggs || 0) > ui.eggsQuery)
        .sort((a, b) => (a.baseEggs || 0) - (b.baseEggs || 0))
    : [];

  $('#eggsSummary').innerHTML = `
    <strong>${exact.length} recette${exact.length > 1 ? 's' : ''}</strong> faisable${exact.length > 1 ? 's' : ''} directement avec <b>${ui.eggsQuery} œuf${ui.eggsQuery > 1 ? 's' : ''} ou moins</b> (dont ${exact.filter((r) => !r.baseEggs).length} sans œuf)
    ${scaled.length ? `<span class="muted"> + ${scaled.length} adaptable${scaled.length > 1 ? 's' : ''} en réduisant les proportions</span>` : ''}
  `;

  $('#eggsExactGrid').innerHTML = exact.length
    ? exact.map((r) => {
        const n = r.baseEggs || 0;
        const label = n === 0
          ? '🥚 Sans œuf'
          : (r.eggLabel && r.eggLabel !== 'œuf(s)'
              ? `🥚 ${n} ${r.eggLabel.replace(/^\d+\s*/, '')}`
              : `🥚 ${n} œuf${n > 1 ? 's' : ''}`);
        return recipeCardHTML(r, {
          matchBanner: `<div class="match-banner match-ok">✅ ${esc(label)}</div>`
        });
      }).join('')
    : `<div class="card"><p class="muted">Aucune recette trouvée dans cette catégorie.</p></div>`;

  $('#eggsScaledSection').classList.toggle('hidden', scaled.length === 0);
  $('#eggsScaledCountLabel').textContent = ui.eggsQuery;
  $('#eggsScaledGrid').innerHTML = scaled.map((r) => {
    const ratio = ui.eggsQuery / r.baseEggs;
    return recipeCardHTML(r, {
      scale: ratio,
      matchBanner: `<div class="match-banner match-scaled">🔄 Base ${r.baseEggs} œufs → adaptée à ${ui.eggsQuery} œuf(s) (×${formatQty(ratio)})</div>`
    });
  }).join('');
}

// FRIDGE MODE
function renderFridgeView() {
  $$('#fridgeCatGroup .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.cat === ui.fridgeCat));
  $('#fridgeEggVal').textContent = ui.fridgeEggs;

  const allChips = [...FRIDGE_CORE_INGREDIENTS, ...ui.fridgeCustom];
  $('#fridgeChips').innerHTML = allChips
    .map((c) => `<button type="button" class="ing-chip ${ui.fridgeSelected.has(c.key) ? 'active' : ''}" data-fridge-chip="${esc(c.key)}">${esc(c.icon)} ${esc(c.label)}</button>`)
    .join('');

  let candidates = state.recipes;
  if (ui.fridgeCat !== 'Tous') {
    candidates = candidates.filter((r) => r.category === ui.fridgeCat);
  }

  const scored = candidates.map((r) => {
    const nonEggKeys = [...new Set(r.ingredients.filter((i) => !i.isEgg && !PANTRY_BASICS.has(i.key)).map((i) => ({ key: i.key, name: i.name })))];
    const missing = nonEggKeys.filter((item) => !ui.fridgeSelected.has(item.key));
    const needEggs = r.baseEggs || 0;
    const eggsEnough = ui.fridgeEggs >= needEggs;
    const eggsPartial = needEggs > 0 && ui.fridgeEggs > 0 && ui.fridgeEggs < needEggs;

    let status = 'nope';
    let scale = 1;
    let rank = 99;
    let banner = '';

    if (missing.length === 0 && eggsEnough) {
      status = 'exact';
      rank = 1;
      banner = `<div class="match-banner match-ok">✅ Tous les ingrédients + ${needEggs > 0 ? `${needEggs} œuf(s) dispo` : 'sans œuf'} !</div>`;
    } else if (missing.length === 0 && eggsPartial) {
      status = 'scaled';
      scale = ui.fridgeEggs / needEggs;
      rank = 2;
      banner = `<div class="match-banner match-scaled">🔄 Faisable en adaptant à vos ${ui.fridgeEggs} œuf(s) (×${formatQty(scale)})</div>`;
    } else if (missing.length <= 1 && (eggsEnough || eggsPartial)) {
      status = 'almost';
      scale = eggsPartial ? ui.fridgeEggs / needEggs : 1;
      rank = 3;
      const missTxt = missing.length ? missing[0].name : `${needEggs} œufs requis`;
      banner = `<div class="match-banner match-almost">🛒 Il ne manque que : ${esc(missTxt)}</div>`;
    }
    return { recipe: r, status, scale, rank, banner };
  }).filter((x) => x.status !== 'nope').sort((a, b) => a.rank - b.rank);

  const exactCount = scored.filter((s) => s.status === 'exact' || s.status === 'scaled').length;
  const almostCount = scored.length - exactCount;
  $('#fridgeSummary').innerHTML = `
    <strong>${scored.length} recette${scored.length > 1 ? 's' : ''} trouvée${scored.length > 1 ? 's' : ''}</strong> avec <b>${ui.fridgeEggs} œuf${ui.fridgeEggs > 1 ? 's' : ''}</b> et ${ui.fridgeSelected.size} ingrédient${ui.fridgeSelected.size > 1 ? 's' : ''} sélectionné${ui.fridgeSelected.size > 1 ? 's' : ''}
    <span class="muted">(${exactCount} faisable${exactCount > 1 ? 's' : ''} immédiatement, ${almostCount} à 1 ingrédient près)</span>
  `;

  const grid = $('#fridgeMatches');
  if (!scored.length) {
    grid.innerHTML = `<div class="card"><p class="muted">Aucune recette ne correspond encore — essayez de cocher quelques ingrédients supplémentaires ou cliquez sur <b>Tout cocher (placard de base)</b>.</p></div>`;
    return;
  }

  grid.innerHTML = scored.map((s) => recipeCardHTML(s.recipe, { matchBanner: s.banner, scale: s.scale })).join('');
}

// INGREDIENTS MANAGER
const INGREDIENT_EMOJI_CHOICES = [
  '🥚', '🍫', '🧈', '🌾', '🍚', '🍬', '🥛', '🌰', '🥜', '🍓', '🍐',
  '🍎', '🥔', '🥕', '🧅', '🥬', '🍤', '🦆', '🧄', '🌿', '🧂', '✨',
  '🥃', '🍯', '🧀', '🍪', '🥧', '🥣', '🌻', '💧', '🌽', '🥄'
];

function variantRoot(name) {
  return name
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\b(de|d'|du|des|en|poudre|mou|chaud|fondu|noir|dessert|liquide|entier|demi-sel|glace|roux|brun|effilees?|hache)\b/g, ' ')
    .replace(/s\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function collectAllIngredients() {
  const map = new Map();
  for (const r of state.recipes) {
    for (const ing of r.ingredients) {
      const cleanName = (ing.name || '').trim();
      if (!cleanName) continue;
      const norm = cleanName.toLowerCase();
      if (!map.has(norm)) {
        map.set(norm, {
          normName: norm,
          displayName: cleanName,
          icon: ing.icon || '🥄',
          recipes: new Map()
        });
      }
      map.get(norm).recipes.set(r.id, r.title);
    }
  }
  return Array.from(map.values())
    .map((item) => ({
      ...item,
      recipes: Array.from(item.recipes.entries()).map(([id, title]) => ({ id, title }))
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
}

async function applyIngredientUpdates(changes) {
  if (!changes.length) return 0;
  let touchedRecipes = 0;

  for (const r of state.recipes) {
    let recChanged = false;
    for (const ing of r.ingredients) {
      const norm = (ing.name || '').trim().toLowerCase();
      const match = changes.find((c) => c.oldNorm === norm || c.newNorm === norm);
      if (!match) continue;
      if (norm === match.oldNorm) {
        if (ing.name !== match.newName || ing.icon !== match.newIcon) {
          ing.name = match.newName;
          ing.icon = match.newIcon;
          ing.key = guessKeyClient(match.newName);
          ing.isEgg = /oeuf|œuf|blanc.*oeuf|jaune.*oeuf/i.test(match.newName);
          recChanged = true;
        }
      } else if (norm === match.newNorm && ing.icon !== match.newIcon) {
        ing.icon = match.newIcon;
        recChanged = true;
      }
    }
    if (recChanged) touchedRecipes += 1;
  }

  for (const c of changes) {
    const k = guessKeyClient(c.newName);
    const core = FRIDGE_CORE_INGREDIENTS.find((x) => x.key === k);
    if (core) core.icon = c.newIcon;
  }

  await persistState();
  renderAll();
  return touchedRecipes;
}

function renderIngredientsView() {
  const all = collectAllIngredients();
  const rootCounts = {};
  for (const item of all) {
    const root = variantRoot(item.displayName);
    rootCounts[root] = (rootCounts[root] || 0) + 1;
  }

  let list = all;
  if (ui.ingVariantsOnly) {
    list = list.filter((item) => (rootCounts[variantRoot(item.displayName)] || 0) > 1);
  }
  if (ui.ingSearch.trim()) {
    const q = ui.ingSearch.trim().toLowerCase();
    list = list.filter((item) =>
      item.displayName.toLowerCase().includes(q) ||
      item.recipes.some((r) => r.title.toLowerCase().includes(q))
    );
  }

  $('#ingTotalCount').textContent = `${list.length} ingrédient${list.length > 1 ? 's' : ''}`;
  $('#ingApplyAllBtn').classList.add('hidden');
  $('#ingEmojiPalette').classList.add('hidden');

  const container = $('#ingManagerList');
  if (!list.length) {
    container.innerHTML = `<div class="card"><p class="muted">Aucun ingrédient ne correspond à ce filtre.</p></div>`;
    return;
  }

  container.innerHTML = list.map((item) => `
    <div class="ing-mgr-row" data-orig-norm="${esc(item.normName)}" data-orig-name="${esc(item.displayName)}" data-orig-icon="${esc(item.icon)}">
      <div class="ing-icon-group">
        <input type="text" class="ing-icon-input" value="${esc(item.icon)}" title="Icône de l'ingrédient" />
        <button type="button" class="ing-icon-pick-btn" title="Choisir une icône">🎨</button>
      </div>
      <input type="text" class="ing-name-input" value="${esc(item.displayName)}" />
      <div class="ing-usage-pills">
        <span class="small muted" style="font-weight:700;">${item.recipes.length} recette${item.recipes.length > 1 ? 's' : ''} :</span>
        ${item.recipes.map((rec) => `<button type="button" class="ing-recipe-link" data-open-recipe="${esc(rec.id)}">${esc(rec.title)}</button>`).join('')}
      </div>
      <button type="button" class="btn-secondary ing-row-apply" disabled>Appliquer</button>
    </div>
  `).join('');

  function syncDirtyState() {
    const dirtyRows = $$('#ingManagerList .ing-mgr-row').filter((row) => {
      const iconVal = row.querySelector('.ing-icon-input').value.trim() || '🥄';
      const nameVal = row.querySelector('.ing-name-input').value.trim();
      const dirty = Boolean(nameVal) && (iconVal !== row.dataset.origIcon || nameVal !== row.dataset.origName);
      row.classList.toggle('dirty', dirty);
      const btn = row.querySelector('.ing-row-apply');
      btn.disabled = !dirty;
      btn.classList.toggle('btn-primary', dirty);
      btn.classList.toggle('btn-secondary', !dirty);
      return dirty;
    });
    $('#ingApplyAllBtn').classList.toggle('hidden', dirtyRows.length < 2);
  }

  $$('#ingManagerList .ing-icon-input, #ingManagerList .ing-name-input').forEach((inp) => {
    inp.addEventListener('input', syncDirtyState);
  });

  $$('#ingManagerList .ing-row-apply').forEach((btn) => {
    btn.onclick = async () => {
      const row = btn.closest('.ing-mgr-row');
      const newName = row.querySelector('.ing-name-input').value.trim();
      const newIcon = row.querySelector('.ing-icon-input').value.trim() || '🥄';
      if (!newName) return;
      const count = await applyIngredientUpdates([{
        oldNorm: row.dataset.origNorm,
        newNorm: newName.toLowerCase(),
        newName,
        newIcon
      }]);
      showToast(`✅ "${newName}" appliqué à ${count} recette(s) !`);
    };
  });

  $$('#ingManagerList .ing-icon-pick-btn').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const row = btn.closest('.ing-mgr-row');
      const palette = $('#ingEmojiPalette');
      const rect = btn.getBoundingClientRect();
      palette.innerHTML = INGREDIENT_EMOJI_CHOICES.map((em) => `<button type="button" class="ing-emoji-choice" data-pick-em="${esc(em)}">${em}</button>`).join('');
      palette.style.top = `${Math.min(window.innerHeight - 190, rect.bottom + 6)}px`;
      palette.style.left = `${Math.min(window.innerWidth - 300, rect.left)}px`;
      palette.classList.remove('hidden');

      $$('#ingEmojiPalette .ing-emoji-choice').forEach((emBtn) => {
        emBtn.onclick = () => {
          row.querySelector('.ing-icon-input').value = emBtn.dataset.pickEm;
          palette.classList.add('hidden');
          syncDirtyState();
        };
      });
    };
  });

  $('#ingApplyAllBtn').onclick = async () => {
    const changes = $$('#ingManagerList .ing-mgr-row.dirty').map((row) => {
      const newName = row.querySelector('.ing-name-input').value.trim();
      const newIcon = row.querySelector('.ing-icon-input').value.trim() || '🥄';
      return {
        oldNorm: row.dataset.origNorm,
        newNorm: newName.toLowerCase(),
        newName,
        newIcon
      };
    });
    const count = await applyIngredientUpdates(changes);
    showToast(`✅ ${changes.length} ingrédient(s) mis à jour sur ${count} recette(s) !`);
  };
}

async function createRecipeVariant(source) {
  const prof = activeProfile();
  const copy = JSON.parse(JSON.stringify(source));
  const shortName = prof.name.replace(/\s*\(Moi\)\s*/i, '').trim() || prof.name;
  const baseTitle = (source.parentTitle || source.title).replace(/\s*\(variante de [^)]+\)\s*$/i, '').trim();
  copy.id = `var-${Date.now()}`;
  copy.title = `${baseTitle} (variante de ${shortName})`;
  copy.authorId = prof.id;
  copy.parentId = source.parentId || source.id;
  copy.parentTitle = source.parentTitle || source.title;
  copy.familyNotes = [];
  state.recipes.unshift(copy);
  if (!prof.savedIds.includes(copy.id)) prof.savedIds.push(copy.id);
  await persistState();
  renderAll();
  openRecipeModal(copy.id, 1, true);
  showToast('🌿 Variante créée ! Ajustez vos quantités et enregistrez.');
}

// RECIPE MODAL (VIEW + EDIT)
function openRecipeModal(recipeId, initialScale = 1, startInEdit = false) {
  ui.activeRecipeId = recipeId;
  ui.scaleFactor = initialScale || 1;
  ui.editMode = startInEdit;
  renderRecipeModal();
  $('#recipeModal').classList.remove('hidden');
}

function renderRecipeModal() {
  const r = state.recipes.find((x) => x.id === ui.activeRecipeId);
  if (!r) return;

  if (ui.editMode) {
    renderRecipeEditForm(r);
    return;
  }

  const prof = activeProfile();
  const isSaved = prof.savedIds.includes(r.id);
  const author = profileById(r.authorId);
  const scaledServings = Math.max(1, Math.round(r.baseServings * ui.scaleFactor));
  const scaledEggs = r.baseEggs > 0 ? Math.max(1, Math.round(r.baseEggs * ui.scaleFactor * 10) / 10) : 0;

  // Group ingredients
  const groups = {};
  for (const ing of r.ingredients) {
    const g = ing.group || 'Ingrédients';
    if (!groups[g]) groups[g] = [];
    groups[g].push(ing);
  }

  const ingHtml = Object.entries(groups).map(([gName, items]) => `
    <div class="ing-group-title">${esc(gName)}</div>
    <ul class="ing-list">
      ${items.map((ing) => `
        <li>
          <span>${esc(ing.icon || '🥄')} ${esc(ing.name)}</span>
          <span class="ing-qty">${formatQty(ing.qty * ui.scaleFactor)} ${esc(ing.unit)}</span>
        </li>
      `).join('')}
    </ul>
  `).join('');

  $('#recipeModalBody').innerHTML = `
    <div class="detail-hero">
      ${r.photo ? `
        <img class="detail-hero-bg" src="${esc(r.photo)}" alt="" aria-hidden="true" />
        <img class="detail-hero-img" src="${esc(r.photo)}" alt="${esc(r.title)}" />
      ` : `<span class="detail-hero-emoji">${esc(r.emoji || '🍽️')}</span>`}
      <div class="photo-hero-actions">
        ${r.photo ? `<button type="button" class="photo-upload-pill" id="reframePhotoBtn">🎯 Recadrer</button>` : ''}
        <label class="photo-upload-pill">
          📷 ${r.photo ? 'Changer la photo' : 'Ajouter une photo'}
          <input type="file" id="recipePhotoInput" accept="image/*" class="hidden" />
        </label>
      </div>
    </div>

    <div class="detail-content">
      <div class="detail-header">
        <div>
          <span class="meta-pill">${esc(r.category)}</span>
          <label class="small muted" style="margin-left:0.2rem;">Créée par :
            <select id="modalAuthorSelect" class="meta-pill-select" title="Choisir qui a créé cette fiche">
              ${state.profiles.map((p) => `<option value="${esc(p.id)}" ${p.id === r.authorId ? 'selected' : ''}>${esc(p.avatar)} ${esc(p.name)}</option>`).join('')}
            </select>
          </label>
          ${r.sourceFile ? `<span class="meta-pill">📄 ${esc(r.sourceFile)}</span>` : ''}
          ${r.parentId ? `<button type="button" class="meta-pill" id="modalParentLink" style="background:#e6f3eb;color:#2f6b47;border:1px solid #b9dec8;cursor:pointer;">🌿 Variante de : ${esc(r.parentTitle || 'l’originale')}</button>` : ''}
          <h2 style="margin-top:0.5rem;">${esc(r.title)}</h2>
        </div>
        <div class="row-gap">
          <button type="button" class="btn-sage" id="modalToggleSave">${isSaved ? '✓ Dans mon carnet' : '+ Ajouter chez moi'}</button>
          <button type="button" class="btn-secondary" id="modalPdfBtn" title="Télécharger ou partager cette recette en PDF">📄 PDF</button>
          <button type="button" class="btn-secondary" id="modalDuplicateBtn" title="Dupliquer cette recette pour créer une variante personnelle">📋 Variante</button>
          <button type="button" class="btn-secondary" id="modalEditBtn">✏️ Modifier</button>
          <button type="button" class="btn-primary" id="modalShareBtn">🔔 Partager</button>
          ${ui.tab === 'family-lib' ? `<button type="button" class="btn-secondary" id="modalDeleteBtn" title="Supprimer cette recette" style="color:#b42318;">🗑️</button>` : ''}
        </div>
      </div>

      <div class="time-bar">
        <div class="time-chip">⏱️ Préparation : <b>${formatDuration(r.prepMinutes)}</b></div>
        <div class="time-chip">⏳ Repos : <b>${formatDuration(r.restMinutes)}</b></div>
        <div class="time-chip">🔥 Cuisson : <b>${formatDuration(r.cookMinutes)}</b></div>
      </div>

      <div class="modal-labels-box">
        <div class="row-between" style="margin-bottom:0.6rem; flex-wrap:wrap; gap:0.5rem;">
          <strong>🏷️ Labels (plusieurs choix possibles)</strong>
          <div class="inline-form" style="width:100%; max-width:290px; align-items:center;">
            <input type="text" id="modalNewLabelInput" placeholder="Nouveau label..." style="height:36px; padding:0 0.7rem; font-size:0.84rem; margin:0;" />
            <button type="button" class="btn-secondary" id="modalNewLabelBtn" style="height:36px; padding:0 0.85rem; font-size:0.82rem; margin:0;">+ Ajouter</button>
          </div>
        </div>
        <div class="chips-wrap">
          ${(state.labels || []).map((lbl) => {
            const has = (r.labels || []).includes(lbl);
            return `<button type="button" class="label-pill ${has ? 'active' : ''}" data-modal-toggle-label="${esc(lbl)}">${has ? '✓ ' : '+ '}${esc(lbl)}</button>`;
          }).join('')}
        </div>
      </div>

      <div class="scaler-box">
        <div>
          <strong>⚖️ Ajuster automatiquement les quantités</strong>
          <div class="muted small">Modifiez les portions ou votre nombre d'œufs disponibles (ratio actuel : ×${formatQty(ui.scaleFactor)})</div>
        </div>
        <div class="scaler-controls">
          <div>
            <span class="small muted">Portions (${esc(r.servingsUnit || 'pers.')})</span>
            <div class="stepper">
              <button type="button" id="scaleServMinus">−</button>
              <span>${scaledServings}</span>
              <button type="button" id="scaleServPlus">+</button>
            </div>
          </div>
          ${r.baseEggs > 0 ? `
          <div>
            <span class="small muted">🥚 Nombre d'œufs</span>
            <div class="stepper">
              <button type="button" id="scaleEggMinus">−</button>
              <span>${formatQty(scaledEggs)}</span>
              <button type="button" id="scaleEggPlus">+</button>
            </div>
          </div>` : ''}
          <button type="button" class="link-btn" id="scaleReset">Réinitialiser</button>
        </div>
      </div>

      <div class="detail-top-grid">
        <div class="panel-box">
          <h3>🧺 Ingrédients</h3>
          ${ingHtml}
        </div>
        <div class="panel-box">
          <h3>🥣 Matériel spécifique</h3>
          <ul class="equip-list">
            ${(r.equipment || []).map((e) => `<li>${esc(e)}</li>`).join('')}
          </ul>
          ${r.notes ? `<div style="margin-top:1rem; padding-top:0.8rem; border-top:1px dashed var(--border);"><strong>💡 Notes :</strong><p class="muted small" style="margin:0.3rem 0 0;">${esc(r.notes)}</p></div>` : ''}
        </div>
      </div>

      <div>
        <h3>👩‍🍳 Déroulé de la recette</h3>
        <ol class="steps-list">
          ${r.steps.map((st, idx) => `
            <li class="step-item" data-step-toggle>
              <span class="step-num">${idx + 1}</span>
              <span>${esc(st)}</span>
            </li>
          `).join('')}
        </ol>
      </div>

      <div class="notas-box">
        <h3>💬 Notas &amp; avis de la famille</h3>
        <div class="notas-list">
          ${(r.familyNotes || []).length
            ? (r.familyNotes || []).map((n) => {
                const nAuthor = profileById(n.authorId);
                const dateStr = n.createdAt ? new Date(n.createdAt).toLocaleDateString('fr-FR') : '';
                return `
                  <div class="nota-item">
                    <div class="nota-head">
                      <span><b style="display:inline-flex;align-items:center;gap:0.35rem;">${avatarHTML(nAuthor, 20)} ${esc(nAuthor.name)}</b>${dateStr ? ` • ${esc(dateStr)}` : ''}</span>
                      <button type="button" class="btn-ghost" data-del-nota="${esc(n.id)}" title="Supprimer ce nota" style="padding:0.15rem 0.4rem;">🗑️</button>
                    </div>
                    <div>${esc(n.text)}</div>
                    ${n.photo ? `<img src="${esc(n.photo)}" alt="Réalisation" class="nota-thumb" data-open-lightbox="${esc(n.photo)}" />` : ''}
                  </div>
                `;
              }).join('')
            : `<p class="muted small" style="margin:0;">Aucun nota pour le moment. Soyez le premier à laisser un avis ou une astuce !</p>`
          }
        </div>
        <div class="nota-form">
          <div class="inline-form">
            <input type="text" id="newNotaInput" placeholder="Ajouter un nota en tant que ${esc(prof.name)}..." />
            <label class="btn-secondary" title="Ajouter une petite photo de votre réalisation (compressée automatiquement)" style="cursor:pointer;">
              📷
              <input type="file" id="notaPhotoInput" accept="image/*" class="hidden" />
            </label>
            <button type="button" class="btn-primary" id="addNotaBtn">Ajouter</button>
          </div>
          <div id="notaPendingPreview" class="nota-pending-preview hidden"></div>
        </div>
      </div>
    </div>
  `;

  $('#modalToggleSave').onclick = () => {
    toggleSaveRecipe(r.id);
    renderRecipeModal();
  };
  $('#modalAuthorSelect').onchange = async (e) => {
    r.authorId = e.target.value;
    await persistState();
    renderAll();
    showToast(`👤 Fiche attribuée à ${profileById(r.authorId).name}`);
  };
  if ($('#modalParentLink')) {
    $('#modalParentLink').onclick = () => {
      if (state.recipes.some((x) => x.id === r.parentId)) {
        openRecipeModal(r.parentId, 1, false);
      } else {
        showToast("La recette d'origine n'est plus dans la bibliothèque.");
      }
    };
  }
  $('#modalPdfBtn').onclick = () => exportRecipePdf(r, ui.scaleFactor);
  $('#modalDuplicateBtn').onclick = () => createRecipeVariant(r);
  $('#modalEditBtn').onclick = () => {
    if (ui.tab === 'my-book' && r.authorId !== state.activeProfileId) {
      createRecipeVariant(r);
      return;
    }
    ui.editMode = true;
    renderRecipeModal();
  };
  if ($('#modalDeleteBtn')) {
    $('#modalDeleteBtn').onclick = () => openDeleteRecipeModal(r.id);
  }
  $('#modalShareBtn').onclick = () => openShareModal(r.id);

  $('#scaleServMinus').onclick = () => {
    const next = Math.max(1, scaledServings - 1);
    ui.scaleFactor = next / r.baseServings;
    renderRecipeModal();
  };
  $('#scaleServPlus').onclick = () => {
    const next = scaledServings + 1;
    ui.scaleFactor = next / r.baseServings;
    renderRecipeModal();
  };
  if (r.baseEggs > 0) {
    $('#scaleEggMinus').onclick = () => {
      const next = Math.max(1, Math.round(scaledEggs) - 1);
      ui.scaleFactor = next / r.baseEggs;
      renderRecipeModal();
    };
    $('#scaleEggPlus').onclick = () => {
      const next = Math.round(scaledEggs) + 1;
      ui.scaleFactor = next / r.baseEggs;
      renderRecipeModal();
    };
  }
  $('#scaleReset').onclick = () => {
    ui.scaleFactor = 1;
    renderRecipeModal();
  };

  $$('[data-step-toggle]').forEach((el) => {
    el.onclick = () => el.classList.toggle('checked');
  });

  $$('[data-modal-toggle-label]').forEach((btn) => {
    btn.onclick = async () => {
      const lbl = btn.dataset.modalToggleLabel;
      if (!r.labels) r.labels = [];
      const i = r.labels.indexOf(lbl);
      if (i >= 0) r.labels.splice(i, 1);
      else r.labels.push(lbl);
      await persistState();
      renderAll();
      renderRecipeModal();
    };
  });

  $('#modalNewLabelBtn').onclick = async () => {
    const val = $('#modalNewLabelInput').value.trim();
    if (!val) return;
    if (!state.labels) state.labels = [];
    if (!state.labels.includes(val)) state.labels.push(val);
    if (!r.labels) r.labels = [];
    if (!r.labels.includes(val)) r.labels.push(val);
    await persistState();
    renderAll();
    renderRecipeModal();
    showToast(`🏷️ Label "${val}" ajouté !`);
  };

  let pendingNotaPhotoDataUrl = '';
  let pendingNotaPhotoName = 'realisation.jpg';

  $('#notaPhotoInput').onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    pendingNotaPhotoName = file.name || 'realisation.jpg';
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Light compression: max 600px, JPEG 0.72 (~25-50 KB)
        const maxDim = 600;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        pendingNotaPhotoDataUrl = c.toDataURL('image/jpeg', 0.72);
        const prev = $('#notaPendingPreview');
        prev.innerHTML = `<img src="${pendingNotaPhotoDataUrl}" alt="Aperçu" /><span>Photo prête (compressée)</span><button type="button" class="link-btn" id="clearNotaPhotoBtn">Retirer</button>`;
        prev.classList.remove('hidden');
        $('#clearNotaPhotoBtn').onclick = () => {
          pendingNotaPhotoDataUrl = '';
          prev.classList.add('hidden');
          prev.innerHTML = '';
        };
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  $$('[data-open-lightbox]').forEach((imgEl) => {
    imgEl.onclick = () => {
      $('#lightboxImg').src = imgEl.dataset.openLightbox;
      $('#photoLightboxModal').classList.remove('hidden');
    };
  });

  $('#addNotaBtn').onclick = async () => {
    const text = $('#newNotaInput').value.trim();
    if (!text && !pendingNotaPhotoDataUrl) return;
    const btn = $('#addNotaBtn');
    btn.disabled = true;
    btn.textContent = '⏳';
    try {
      let photoUrl = '';
      if (pendingNotaPhotoDataUrl) {
        const upRes = await apiFetch('/api/upload-photo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: `nota_${pendingNotaPhotoName}`, dataUrl: pendingNotaPhotoDataUrl })
        });
        const upData = await upRes.json();
        if (upData.url) photoUrl = upData.url;
      }
      if (!r.familyNotes) r.familyNotes = [];
      r.familyNotes.push({
        id: `fn-${Date.now()}`,
        authorId: state.activeProfileId,
        text: text || 'Ma réalisation !',
        photo: photoUrl,
        createdAt: new Date().toISOString()
      });
      await persistState();
      renderAll();
      renderRecipeModal();
      showToast(photoUrl ? '💬 Nota et photo ajoutés !' : '💬 Nota ajouté !');
    } catch (err) {
      showToast(`❌ Impossible d'ajouter le nota : ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Ajouter';
    }
  };

  $$('[data-del-nota]').forEach((btn) => {
    btn.onclick = async () => {
      r.familyNotes = (r.familyNotes || []).filter((n) => n.id !== btn.dataset.delNota);
      await persistState();
      renderAll();
      renderRecipeModal();
    };
  });

  if ($('#reframePhotoBtn')) {
    $('#reframePhotoBtn').onclick = () => openPhotoCropModal(r, null);
  }

  $('#recipePhotoInput').onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      openPhotoCropModal(r, { filename: file.name, dataUrl: reader.result });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };
}

let cropSession = { recipe: null, pendingUpload: null, img: null, zoom: 1, normX: 0, normY: 0 };

function renderCropToCanvas(canvas, img, zoom, normX, normY) {
  const ctx = canvas.getContext('2d');
  const cw = canvas.width;
  const ch = canvas.height;
  ctx.clearRect(0, 0, cw, ch);
  if (!img || !img.naturalWidth) return;

  const baseScale = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
  const drawW = img.naturalWidth * baseScale * zoom;
  const drawH = img.naturalHeight * baseScale * zoom;
  const maxX = Math.max(0, (drawW - cw) / 2);
  const maxY = Math.max(0, (drawH - ch) / 2);

  const dx = (cw - drawW) / 2 + normX * maxX;
  const dy = (ch - drawH) / 2 + normY * maxY;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function updateCropPreview() {
  cropSession.zoom = Math.max(1, Math.min(2.5, cropSession.zoom));
  cropSession.normX = Math.max(-1, Math.min(1, cropSession.normX));
  cropSession.normY = Math.max(-1, Math.min(1, cropSession.normY));

  renderCropToCanvas($('#cropCanvas'), cropSession.img, cropSession.zoom, cropSession.normX, cropSession.normY);

  const zoomPct = Math.round(cropSession.zoom * 100);
  const xPct = Math.round(cropSession.normX * 100);
  const yPct = Math.round(cropSession.normY * 100);
  $('#cropRangeZoom').value = zoomPct;
  $('#cropRangeX').value = xPct;
  $('#cropRangeY').value = yPct;
  $('#cropValZoom').textContent = `${zoomPct}%`;
  $('#cropValX').textContent = `${xPct}%`;
  $('#cropValY').textContent = `${yPct}%`;
  $('#cropPosLabel').textContent = `Zoom ${zoomPct}%`;
}

function openPhotoCropModal(recipe, pendingUpload) {
  const saved = !pendingUpload && recipe.cropState ? recipe.cropState : { zoom: 1, normX: 0, normY: 0 };
  const src = pendingUpload ? pendingUpload.dataUrl : (recipe.originalPhoto || recipe.photo);
  cropSession = { recipe, pendingUpload, img: null, zoom: saved.zoom || 1, normX: saved.normX || 0, normY: saved.normY || 0 };

  const img = new Image();
  if (src && !src.startsWith('data:')) {
    img.crossOrigin = 'anonymous';
  }
  img.onload = () => {
    cropSession.img = img;
    updateCropPreview();
  };
  img.onerror = () => {
    showToast('❌ Impossible de charger la photo pour le recadrage.');
  };
  img.src = src;
  $('#photoCropModal').classList.remove('hidden');
}

(function bindPhotoCropControls() {
  const box = $('#cropPreviewBox');
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  box.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    box.setPointerCapture(e.pointerId);
  });

  box.addEventListener('pointermove', (e) => {
    if (!dragging || !cropSession.img) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;

    const rect = box.getBoundingClientRect();
    const cw = rect.width || 640;
    const ch = rect.height || 360;
    const baseScale = Math.max(cw / cropSession.img.naturalWidth, ch / cropSession.img.naturalHeight);
    const maxX = Math.max(1, (cropSession.img.naturalWidth * baseScale * cropSession.zoom - cw) / 2);
    const maxY = Math.max(1, (cropSession.img.naturalHeight * baseScale * cropSession.zoom - ch) / 2);

    cropSession.normX += dx / maxX;
    cropSession.normY += dy / maxY;
    updateCropPreview();
  });

  box.addEventListener('pointerup', () => { dragging = false; });
  box.addEventListener('pointercancel', () => { dragging = false; });

  box.addEventListener('wheel', (e) => {
    e.preventDefault();
    cropSession.zoom += e.deltaY < 0 ? 0.1 : -0.1;
    updateCropPreview();
  }, { passive: false });

  $('#cropRangeZoom').oninput = (e) => {
    cropSession.zoom = Number(e.target.value) / 100;
    updateCropPreview();
  };
  $('#cropRangeX').oninput = (e) => {
    cropSession.normX = Number(e.target.value) / 100;
    updateCropPreview();
  };
  $('#cropRangeY').oninput = (e) => {
    cropSession.normY = Number(e.target.value) / 100;
    updateCropPreview();
  };

  $$('[data-crop-preset]').forEach((btn) => {
    btn.onclick = () => {
      const [nx, ny] = btn.dataset.cropPreset.split(',').map(Number);
      cropSession.normX = nx;
      cropSession.normY = ny;
      updateCropPreview();
    };
  });

  const closeCrop = () => $('#photoCropModal').classList.add('hidden');
  $('#closePhotoCropModal').onclick = closeCrop;
  $('#cropCancelBtn').onclick = closeCrop;

  $('#cropSaveBtn').onclick = async () => {
    const r = cropSession.recipe;
    if (!r || !cropSession.img) {
      showToast('❌ Image pas encore chargée, réessayez.');
      return;
    }

    const saveBtn = $('#cropSaveBtn');
    const prevText = saveBtn.textContent;
    saveBtn.disabled = true;
    saveBtn.textContent = '⏳ Enregistrement...';

    try {
      if (cropSession.pendingUpload) {
        const origResp = await apiFetch('/api/upload-photo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cropSession.pendingUpload)
        });
        const origOut = await origResp.json();
        if (origOut.error || !origOut.url) {
          showToast('❌ Erreur lors de l’envoi de la photo');
          return;
        }
        r.originalPhoto = origOut.url;
      } else if (!r.originalPhoto) {
        r.originalPhoto = r.photo;
      }

      const outCanvas = document.createElement('canvas');
      outCanvas.width = 1200;
      outCanvas.height = 675;
      renderCropToCanvas(outCanvas, cropSession.img, cropSession.zoom, cropSession.normX, cropSession.normY);
      const croppedDataUrl = outCanvas.toDataURL('image/jpeg', 0.92);

      const baseName = (cropSession.pendingUpload?.filename || `${r.id}_crop.jpg`);
      const cropResp = await apiFetch('/api/upload-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: `crop_${baseName}`, dataUrl: croppedDataUrl })
      });
      const cropOut = await cropResp.json();
      if (cropOut.error || !cropOut.url) {
        showToast('❌ Erreur lors de la sauvegarde du cadrage');
        return;
      }

      r.photo = cropOut.url;
      r.cropState = { zoom: cropSession.zoom, normX: cropSession.normX, normY: cropSession.normY };
      await persistState();
      closeCrop();
      renderAll();
      renderRecipeModal();
      showToast('📷 Photo recadrée et enregistrée !');
    } catch (err) {
      showToast(`❌ Impossible d’enregistrer le cadrage : ${err.message}`);
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = prevText;
    }
  };
})();

function renderRecipeEditForm(r) {
  ui.editDirty = false;
  $('#recipeModalBody').innerHTML = `
    <div class="detail-content">
      <h2>✏️ Modifier la fiche recette</h2>
      <div class="stack-form">
        <div class="edit-grid" style="grid-template-columns: 1.4fr 1fr 1fr;">
          <div>
            <label class="field-label">Titre</label>
            <input type="text" id="edTitle" value="${esc(r.title)}" style="width:100%" />
          </div>
          <div>
            <label class="field-label">Sous-répertoire</label>
            <select id="edCat" style="width:100%">
              <option ${r.category === 'Entrées / Apéro' ? 'selected' : ''}>Entrées / Apéro</option>
              <option ${r.category === 'Plats' ? 'selected' : ''}>Plats</option>
              <option ${r.category === 'Desserts' ? 'selected' : ''}>Desserts</option>
            </select>
          </div>
          <div>
            <label class="field-label">Créée par (Auteur)</label>
            <select id="edAuthor" style="width:100%">
              ${state.profiles.map((p) => `<option value="${esc(p.id)}" ${p.id === r.authorId ? 'selected' : ''}>${esc(p.avatar)} ${esc(p.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="edit-grid">
          <div>
            <label class="field-label">Portions de base (${esc(r.servingsUnit || 'pers.')})</label>
            <input type="number" id="edServings" min="1" value="${r.baseServings}" style="width:100%" />
          </div>
          <div>
            <label class="field-label">Nombre d'œufs de base</label>
            <input type="number" id="edEggs" min="0" value="${r.baseEggs || 0}" style="width:100%" />
          </div>
        </div>

        <div class="edit-grid" style="grid-template-columns: repeat(3, 1fr);">
          <div>
            <label class="field-label">Préparation (min)</label>
            <input type="number" id="edPrep" min="0" value="${r.prepMinutes || 0}" style="width:100%" />
          </div>
          <div>
            <label class="field-label">Repos (min)</label>
            <input type="number" id="edRest" min="0" value="${r.restMinutes || 0}" style="width:100%" />
          </div>
          <div>
            <label class="field-label">Cuisson (min)</label>
            <input type="number" id="edCook" min="0" value="${r.cookMinutes || 0}" style="width:100%" />
          </div>
        </div>

        <div>
          <label class="field-label">Matériel spécifique (séparé par des virgules)</label>
          <input type="text" id="edEquip" value="${esc((r.equipment || []).join(', '))}" style="width:100%" />
        </div>

        <div>
          <div class="row-between">
            <label class="field-label">Ingrédients (icône, nom, quantité, unité, section)</label>
            <button type="button" class="link-btn" id="edAddIng">+ Ajouter un ingrédient</button>
          </div>
          <div id="edIngList">
            ${r.ingredients.map((ing, idx) => editIngRowHTML(ing, idx)).join('')}
          </div>
        </div>

        <div>
          <label class="field-label">Déroulé (une étape par ligne)</label>
          <textarea id="edSteps" rows="6">${esc(r.steps.join('\n'))}</textarea>
        </div>

        <div>
          <label class="field-label">Notes / Astuces</label>
          <textarea id="edNotes" rows="2">${esc(r.notes || '')}</textarea>
        </div>

        <div class="row-gap">
          <button type="button" class="btn-primary" id="edSaveBtn">💾 Enregistrer les modifications</button>
          <button type="button" class="btn-secondary" id="edCancelBtn">Annuler</button>
        </div>
      </div>
    </div>
  `;

  $('#edAddIng').onclick = () => {
    const idx = $$('#edIngList .edit-ing-row').length;
    $('#edIngList').insertAdjacentHTML('beforeend', editIngRowHTML({ icon: '🥄', name: '', qty: 100, unit: 'g', group: 'Ingrédients' }, idx));
    ui.editDirty = true;
    bindIngDeleteButtons();
  };

  function bindIngDeleteButtons() {
    $$('[data-del-ing]').forEach((btn) => {
      btn.onclick = () => {
        btn.closest('.edit-ing-row').remove();
        ui.editDirty = true;
      };
    });
  }
  bindIngDeleteButtons();

  $('#recipeModalBody').querySelectorAll('input, select, textarea').forEach((el) => {
    el.addEventListener('input', () => { ui.editDirty = true; });
    el.addEventListener('change', () => { ui.editDirty = true; });
  });

  $('#edCancelBtn').onclick = () => attemptExitEdit('back-to-view');

  $('#edSaveBtn').onclick = async () => {
    await saveCurrentRecipeEdits();
    ui.editMode = false;
    renderAll();
    renderRecipeModal();
  };
}

async function saveCurrentRecipeEdits() {
  const r = state.recipes.find((x) => x.id === ui.activeRecipeId);
  if (!r) return;
  r.title = $('#edTitle').value.trim() || r.title;
  r.category = $('#edCat').value;
  r.authorId = $('#edAuthor').value || r.authorId;
  r.baseServings = Math.max(1, Number($('#edServings').value) || 4);
  r.baseEggs = Math.max(0, Number($('#edEggs').value) || 0);
  r.prepMinutes = Math.max(0, Number($('#edPrep').value) || 0);
  r.restMinutes = Math.max(0, Number($('#edRest').value) || 0);
  r.cookMinutes = Math.max(0, Number($('#edCook').value) || 0);
  r.equipment = $('#edEquip').value.split(',').map((s) => s.trim()).filter(Boolean);
  r.ingredients = $$('#edIngList .edit-ing-row').map((row) => {
    const name = row.querySelector('.ed-ing-name').value.trim();
    const qty = parseFloat(row.querySelector('.ed-ing-qty').value) || 0;
    const unit = row.querySelector('.ed-ing-unit').value.trim();
    const group = row.querySelector('.ed-ing-group').value.trim() || 'Ingrédients';
    const icon = row.querySelector('.ed-ing-icon').value.trim() || '🥄';
    const isEgg = /oeuf|œuf|blanc.*oeuf|jaune.*oeuf/i.test(name);
    return { group, name, key: guessKeyClient(name), qty, unit, icon, isEgg };
  }).filter((x) => x.name);
  r.steps = $('#edSteps').value.split('\n').map((s) => s.trim()).filter(Boolean);
  r.notes = $('#edNotes').value.trim();

  await persistState();
  ui.editDirty = false;
  showToast('✅ Recette enregistrée !');
}

function executeEditExit(action) {
  ui.editMode = false;
  ui.editDirty = false;
  ui.pendingEditExit = null;
  if (action === 'back-to-view') {
    renderRecipeModal();
    const card = $('#recipeModal .recipe-modal');
    if (card) card.scrollTop = 0;
  } else {
    $('#recipeModal').classList.add('hidden');
  }
}

function attemptExitEdit(action) {
  if (ui.editMode && ui.editDirty) {
    ui.pendingEditExit = action;
    $('#unsavedModal').classList.remove('hidden');
    return;
  }
  executeEditExit(action);
}

function editIngRowHTML(ing) {
  return `
    <div class="edit-ing-row">
      <input type="text" class="ed-ing-icon" value="${esc(ing.icon || '🥄')}" title="Icône" />
      <input type="text" class="ed-ing-name" value="${esc(ing.name)}" placeholder="Ingrédient" />
      <input type="number" step="any" class="ed-ing-qty" value="${ing.qty}" />
      <input type="text" class="ed-ing-unit" value="${esc(ing.unit)}" placeholder="g, cl..." />
      <input type="text" class="ed-ing-group" value="${esc(ing.group || 'Ingrédients')}" placeholder="Section" />
      <button type="button" class="btn-ghost" data-del-ing title="Supprimer">🗑️</button>
    </div>
  `;
}

function guessKeyClient(name) {
  const low = name.toLowerCase();
  if (low.includes('oeuf') || low.includes('œuf')) return 'oeuf';
  if (low.includes('chocolat')) return 'chocolat_noir';
  if (low.includes('beurre')) return 'beurre';
  if (low.includes('farine')) return 'farine';
  if (low.includes('sucre')) return 'sucre';
  if (low.includes('lait')) return 'lait';
  if (low.includes('amande')) return 'poudre_amande';
  return low.replace(/[^a-z0-9]+/g, '_').slice(0, 20) || 'autre';
}

async function toggleSaveRecipe(recipeId) {
  const prof = activeProfile();
  const idx = prof.savedIds.indexOf(recipeId);
  if (idx >= 0) {
    prof.savedIds.splice(idx, 1);
    showToast(`Retirée du carnet de ${prof.name}`);
  } else {
    prof.savedIds.push(recipeId);
    showToast(`✓ Ajoutée au carnet de ${prof.name}`);
  }
  await persistState();
  renderAll();
}

// SHARE & NOTIFICATIONS
function openShareModal(recipeId) {
  ui.shareRecipeId = recipeId;
  const r = state.recipes.find((x) => x.id === recipeId);
  $('#shareRecipeTitle').textContent = `Recette : ${r.title}`;
  const others = state.profiles.filter((p) => p.id !== state.activeProfileId);
  $('#shareRecipients').innerHTML = others
    .map((p) => `
      <label class="checkbox-row">
        <input type="checkbox" value="${esc(p.id)}" checked />
        <span style="display:inline-flex;align-items:center;gap:0.35rem;">${avatarHTML(p, 20)} <b>${esc(p.name)}</b></span>
      </label>
    `).join('');
  $('#shareMessage').value = '';
  $('#shareModal').classList.remove('hidden');
}

async function sendShareNotifications() {
  const recipients = $$('#shareRecipients input:checked').map((i) => i.value);
  if (!recipients.length) {
    showToast('Sélectionnez au moins un destinataire');
    return;
  }
  const msg = $('#shareMessage').value.trim() || 'Regarde cette recette de famille !';
  const now = new Date().toISOString();
  for (const toId of recipients) {
    state.notifications.unshift({
      id: `notif-${Date.now()}-${toId}`,
      fromProfileId: state.activeProfileId,
      toProfileId: toId,
      recipeId: ui.shareRecipeId,
      message: msg,
      createdAt: now,
      read: false
    });
  }
  await persistState();
  const sender = activeProfile();
  const rec = state.recipes.find((r) => r.id === ui.shareRecipeId);
  try {
    await apiFetch('/api/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toProfileIds: recipients,
        title: `${sender.name} partage : ${rec ? rec.title : 'une recette'}`,
        body: msg,
        recipeId: ui.shareRecipeId
      })
    });
  } catch (_) {}
  $('#shareModal').classList.add('hidden');
  renderTopbar();
  showToast(`🔔 Notification envoyée à ${recipients.length} membre(s) !`);
}

function openNotifModal() {
  const mine = state.notifications.filter((n) => n.toProfileId === state.activeProfileId);
  const prof = activeProfile();
  const list = $('#notifList');
  if (!mine.length) {
    list.innerHTML = `<p class="muted">Aucune notification pour <b>${esc(prof.name)}</b> pour l'instant.</p>`;
  } else {
    list.innerHTML = mine.map((n) => {
      const from = profileById(n.fromProfileId);
      const rec = state.recipes.find((r) => r.id === n.recipeId);
      const alreadySaved = rec && prof.savedIds.includes(rec.id);
      return `
        <div class="notif-item ${n.read ? '' : 'unread'}">
          <div><b style="display:inline-flex;align-items:center;gap:0.35rem;">${avatarHTML(from, 20)} ${esc(from.name)}</b> vous partage <b>${esc(rec ? rec.title : 'une recette')}</b></div>
          <p class="small" style="margin:0.35rem 0;">« ${esc(n.message)} »</p>
          <div class="row-gap">
            ${rec ? `<button type="button" class="btn-secondary" data-notif-open="${esc(rec.id)}" data-notif-id="${esc(n.id)}">Voir la recette</button>` : ''}
            ${rec && !alreadySaved ? `<button type="button" class="btn-sage" data-notif-accept="${esc(rec.id)}" data-notif-id="${esc(n.id)}">+ Ajouter chez moi</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }
  $('#notifModal').classList.remove('hidden');
}

// IMPORT HANDLERS
async function addDraftAndEdit(recipe) {
  recipe.authorId = state.activeProfileId;
  state.recipes.unshift(recipe);
  const prof = activeProfile();
  if (!prof.savedIds.includes(recipe.id)) prof.savedIds.push(recipe.id);
  await persistState();
  ui.tab = 'my-book';
  ui.category = 'Tous';
  renderAll();
  openRecipeModal(recipe.id, 1, true);
}

// EVENT DELEGATION
document.addEventListener('click', async (e) => {
  const nav = e.target.closest('.nav-btn');
  if (nav) {
    ui.tab = nav.dataset.tab;
    renderViews();
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }

  const folder = e.target.closest('#folderTabs .folder-pill');
  if (folder) {
    ui.category = folder.dataset.cat;
    renderRecipesView();
    return;
  }

  const labelPill = e.target.closest('[data-label-filter]');
  if (labelPill) {
    ui.labelFilter = labelPill.dataset.labelFilter;
    renderRecipesView();
    return;
  }

  if (e.target.closest('#quickAddLabelBtn')) {
    const bar = $('#labelFilterBar');
    if (bar && !$('#inlineNewLabelInput')) {
      bar.insertAdjacentHTML('beforeend', `
        <span class="inline-form" style="display:inline-flex; gap:0.35rem; align-items:center;">
          <input type="text" id="inlineNewLabelInput" placeholder="Ex : Sans gluten" style="padding:0.28rem 0.6rem; font-size:0.8rem; width:140px;" />
          <button type="button" class="btn-primary" id="inlineNewLabelSave" style="padding:0.3rem 0.6rem; font-size:0.78rem;">OK</button>
        </span>
      `);
      $('#inlineNewLabelInput').focus();
    }
    return;
  }

  if (e.target.closest('#inlineNewLabelSave')) {
    const val = ($('#inlineNewLabelInput')?.value || '').trim();
    if (val) {
      if (!state.labels) state.labels = [];
      if (!state.labels.includes(val)) state.labels.push(val);
      ui.labelFilter = val;
      await persistState();
      renderRecipesView();
      showToast(`🏷️ Label "${val}" créé !`);
    }
    return;
  }

  const toggleSaveBtn = e.target.closest('[data-toggle-save]');
  if (toggleSaveBtn) {
    e.stopPropagation();
    await toggleSaveRecipe(toggleSaveBtn.dataset.toggleSave);
    return;
  }

  const shareBtn = e.target.closest('[data-open-share]');
  if (shareBtn) {
    e.stopPropagation();
    openShareModal(shareBtn.dataset.openShare);
    return;
  }

  const delRecBtn = e.target.closest('[data-delete-recipe]');
  if (delRecBtn) {
    e.stopPropagation();
    openDeleteRecipeModal(delRecBtn.dataset.deleteRecipe);
    return;
  }

  const card = e.target.closest('[data-open-recipe]');
  if (card) {
    openRecipeModal(card.dataset.openRecipe, parseFloat(card.dataset.scale || '1'), false);
    return;
  }

  const fridgeCat = e.target.closest('#fridgeCatGroup .seg-btn');
  if (fridgeCat) {
    ui.fridgeCat = fridgeCat.dataset.cat;
    renderFridgeView();
    return;
  }

  const eggPick = e.target.closest('#eggsQuickPills .egg-pill');
  if (eggPick) {
    ui.eggsQuery = Number(eggPick.dataset.eggPick);
    renderEggsView();
    return;
  }

  const eggsCat = e.target.closest('#eggsCatGroup .seg-btn');
  if (eggsCat) {
    ui.eggsCat = eggsCat.dataset.cat;
    renderEggsView();
    return;
  }

  const chip = e.target.closest('[data-fridge-chip]');
  if (chip) {
    const k = chip.dataset.fridgeChip;
    if (ui.fridgeSelected.has(k)) ui.fridgeSelected.delete(k);
    else ui.fridgeSelected.add(k);
    renderFridgeView();
    return;
  }

  const notifOpen = e.target.closest('[data-notif-open]');
  if (notifOpen) {
    const n = state.notifications.find((x) => x.id === notifOpen.dataset.notifId);
    if (n) n.read = true;
    await persistState();
    $('#notifModal').classList.add('hidden');
    renderTopbar();
    openRecipeModal(notifOpen.dataset.notifOpen, 1, false);
    return;
  }

  const notifAcc = e.target.closest('[data-notif-accept]');
  if (notifAcc) {
    const n = state.notifications.find((x) => x.id === notifAcc.dataset.notifId);
    if (n) n.read = true;
    const prof = activeProfile();
    if (!prof.savedIds.includes(notifAcc.dataset.notifAccept)) {
      prof.savedIds.push(notifAcc.dataset.notifAccept);
    }
    await persistState();
    openNotifModal();
    renderAll();
    showToast('✓ Recette ajoutée à votre carnet !');
    return;
  }

  const emojiOpt = e.target.closest('.emoji-opt');
  if (emojiOpt) {
    $$('.emoji-opt').forEach((b) => b.classList.remove('active'));
    emojiOpt.classList.add('active');
    ui.newProfileEmoji = emojiOpt.dataset.emoji;
  }
});

$('#profileSelect').onchange = async (e) => {
  state.activeProfileId = e.target.value;
  await persistState();
  renderAll();
};

$('#searchInput').oninput = (e) => {
  ui.search = e.target.value;
  renderRecipesView();
};

$('#authorFilter').onchange = (e) => {
  ui.authorFilter = e.target.value;
  renderRecipesView();
};

$('#ingManagerSearch').oninput = (e) => {
  ui.ingSearch = e.target.value;
  renderIngredientsView();
};

$('#ingVariantsOnly').onchange = (e) => {
  ui.ingVariantsOnly = e.target.checked;
  renderIngredientsView();
};

document.addEventListener('click', (e) => {
  const palette = $('#ingEmojiPalette');
  if (palette && !palette.classList.contains('hidden') && !e.target.closest('#ingEmojiPalette') && !e.target.closest('.ing-icon-pick-btn')) {
    palette.classList.add('hidden');
  }
});

$('#eggsTabMinus').onclick = () => {
  ui.eggsQuery = Math.max(0, ui.eggsQuery - 1);
  renderEggsView();
};
$('#eggsTabPlus').onclick = () => {
  ui.eggsQuery += 1;
  renderEggsView();
};
$('#eggsIncludeScaled').onchange = (e) => {
  ui.eggsIncludeScaled = e.target.checked;
  renderEggsView();
};

$('#fridgeEggMinus').onclick = () => {
  ui.fridgeEggs = Math.max(0, ui.fridgeEggs - 1);
  renderFridgeView();
};
$('#fridgeEggPlus').onclick = () => {
  ui.fridgeEggs += 1;
  renderFridgeView();
};

$('#fridgePresetAll').onclick = () => {
  ['chocolat_noir', 'beurre', 'farine', 'sucre', 'sucre_glace', 'lait', 'creme_liquide', 'levure', 'vanille', 'poudre_amande', 'cacao'].forEach((k) => ui.fridgeSelected.add(k));
  renderFridgeView();
};

$('#fridgeCustomAdd').onclick = () => {
  const val = $('#fridgeCustomInput').value.trim();
  if (!val) return;
  const key = guessKeyClient(val);
  if (!FRIDGE_CORE_INGREDIENTS.some((c) => c.key === key) && !ui.fridgeCustom.some((c) => c.key === key)) {
    ui.fridgeCustom.push({ key, label: val, icon: '🥗' });
  }
  ui.fridgeSelected.add(key);
  $('#fridgeCustomInput').value = '';
  renderFridgeView();
};

$('#importUrlBtn').onclick = async () => {
  const url = $('#importUrlInput').value.trim();
  if (!url) return;
  $('#importUrlStatus').textContent = '⏳ Extraction de la recette en cours...';
  const res = await apiFetch('/api/import-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url })
  });
  const data = await res.json();
  if (data.error) {
    $('#importUrlStatus').textContent = `❌ ${data.error}`;
    return;
  }
  $('#importUrlStatus').textContent = '✅ Recette extraite ! Ouverture de la fiche...';
  await addDraftAndEdit(data.recipe);
};

const AI_RECIPE_PROMPT = `Convertis la ou les recettes ci-jointes (photo, livre, note manuscrite, lien ou texte) au format JSON exact suivant pour mon application "Recettes en Famille".

Règles strictes :
- Réponds UNIQUEMENT avec du JSON valide (sans texte avant ni après).
- S'il y a plusieurs recettes, renvoie un tableau JSON [ { ... }, { ... } ].
- Corrige les fautes d'orthographe et de frappe.
- "category" doit être EXACTEMENT l'une de ces 3 valeurs : "Entrées / Apéro", "Plats" ou "Desserts".
- "baseEggs" est le nombre entier d'œufs entiers nécessaires au total (0 si sans œuf ; ex : 3 blancs + 3 jaunes -> 3 ; 2 entiers + 2 jaunes -> 4).
- "prepMinutes", "restMinutes" et "cookMinutes" sont des nombres entiers en minutes (0 si non applicable).
- Chaque ingrédient a : "group" (section), "name", "qty" (nombre), "unit", "icon" (1 emoji), "isEgg" (true/false).
- "equipment" liste le matériel spécifique (ex : "Moules à cannelés", "Cercle à pâtisserie 20 cm", "Batteur électrique").
- "labels" peut contenir des étiquettes parmi : "Une tuerie", "À tester", "Classique famille", "Rapide", "Sans cuisson", "Festif".

Modèle JSON à respecter :
{
  "title": "Fraisier de famille",
  "category": "Desserts",
  "emoji": "🍓",
  "baseServings": 6,
  "servingsUnit": "parts",
  "baseEggs": 4,
  "eggLabel": "œufs",
  "prepMinutes": 35,
  "restMinutes": 180,
  "cookMinutes": 20,
  "equipment": ["Cercle à pâtisserie 20 cm", "Batteur électrique"],
  "ingredients": [
    { "group": "Génoise", "name": "Œufs", "qty": 4, "unit": "pièces", "icon": "🥚", "isEgg": true },
    { "group": "Génoise", "name": "Sucre", "qty": 120, "unit": "g", "icon": "🍚", "isEgg": false },
    { "group": "Génoise", "name": "Farine", "qty": 120, "unit": "g", "icon": "🌾", "isEgg": false },
    { "group": "Garniture", "name": "Fraises", "qty": 500, "unit": "g", "icon": "🍓", "isEgg": false }
  ],
  "steps": [
    "Préchauffer le four à 180°C.",
    "Battre les œufs et le sucre puis incorporer la farine délicatement.",
    "Cuire 20 minutes à 180°C."
  ],
  "notes": "Se prépare idéalement la veille.",
  "labels": ["À tester", "Festif"]
}`;

function normalizeImportedRecipe(raw, sourceLabel = 'Import JSON IA') {
  const validCats = ['Entrées / Apéro', 'Plats', 'Desserts'];
  const cat = validCats.includes(raw.category) ? raw.category : 'Desserts';
  const ings = Array.isArray(raw.ingredients) && raw.ingredients.length
    ? raw.ingredients.map((i) => {
        const name = String(i.name || '').trim();
        const isEgg = Boolean(i.isEgg || /oeuf|œuf|blanc.*oeuf|jaune.*oeuf/i.test(name));
        return {
          group: String(i.group || 'Ingrédients').trim(),
          name,
          key: i.key || guessKeyClient(name),
          qty: Number(i.qty) || 0,
          unit: String(i.unit || 'pièce').trim(),
          icon: String(i.icon || '🥄').trim(),
          isEgg
        };
      }).filter((x) => x.name)
    : [{ group: 'Ingrédients', name: 'À compléter', key: 'autre', qty: 1, unit: 'pièce', icon: '🥄', isEgg: false }];

  const labels = Array.isArray(raw.labels) ? raw.labels.map((l) => String(l).trim()).filter(Boolean) : ['À tester'];
  for (const l of labels) {
    if (!state.labels) state.labels = [];
    if (!state.labels.includes(l)) state.labels.push(l);
  }

  return {
    id: `rec-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    title: String(raw.title || 'Recette importée').trim(),
    category: cat,
    authorId: state.activeProfileId,
    sourceFile: String(raw.sourceFile || sourceLabel),
    photo: '',
    emoji: String(raw.emoji || '🍽️'),
    baseServings: Math.max(1, Number(raw.baseServings) || 4),
    servingsUnit: String(raw.servingsUnit || 'personnes'),
    baseEggs: Math.max(0, Number(raw.baseEggs) || 0),
    eggLabel: String(raw.eggLabel || (raw.baseEggs > 0 ? 'œufs' : '')),
    prepMinutes: Math.max(0, Number(raw.prepMinutes) || 0),
    restMinutes: Math.max(0, Number(raw.restMinutes) || 0),
    cookMinutes: Math.max(0, Number(raw.cookMinutes) || 0),
    equipment: Array.isArray(raw.equipment) ? raw.equipment.map((e) => String(e).trim()).filter(Boolean) : [],
    ingredients: ings,
    steps: Array.isArray(raw.steps) && raw.steps.length ? raw.steps.map((s) => String(s).trim()).filter(Boolean) : ['Suivre la préparation.'],
    notes: String(raw.notes || '').trim(),
    labels,
    familyNotes: []
  };
}

async function importFromJsonText(rawText, sourceLabel = 'Import JSON IA') {
  const cleaned = rawText.trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  const items = Array.isArray(parsed) ? parsed : [parsed];
  const valid = items.filter((x) => x && typeof x === 'object' && (x.title || x.ingredients));
  if (!valid.length) throw new Error('Aucune recette valide trouvée dans ce JSON.');

  if (valid.length === 1) {
    await addDraftAndEdit(normalizeImportedRecipe(valid[0], sourceLabel));
    return 1;
  }

  const prof = activeProfile();
  for (const item of valid) {
    const rec = normalizeImportedRecipe(item, sourceLabel);
    state.recipes.unshift(rec);
    if (!prof.savedIds.includes(rec.id)) prof.savedIds.push(rec.id);
  }
  await persistState();
  ui.tab = 'my-book';
  ui.category = 'Tous';
  renderAll();
  showToast(`✅ ${valid.length} recettes importées avec succès !`);
  return valid.length;
}

$('#copyAiPromptBtn').onclick = async () => {
  try {
    await navigator.clipboard.writeText(AI_RECIPE_PROMPT);
    $('#aiPromptStatus').textContent = '✅ Trame copiée ! Collez-la dans ChatGPT, Gemini ou Claude avec votre recette.';
  } catch (_) {
    $('#importPasteArea').value = AI_RECIPE_PROMPT;
    $('#aiPromptStatus').textContent = 'ℹ️ Trame affichée dans la zone de texte à droite (Ctrl+A puis Ctrl+C).';
  }
};

$('#downloadAiPromptBtn').onclick = () => {
  const blob = new Blob([AI_RECIPE_PROMPT], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'trame_ia_recettes_en_famille.txt';
  a.click();
  URL.revokeObjectURL(a.href);
  $('#aiPromptStatus').textContent = '✅ Fichier téléchargé — prêt à partager par message ou mail !';
};

const BACKUP_SECRET_CODE = '1987';
let pendingBackupAction = null;

function openBackupPinModal(desc, onSuccess) {
  pendingBackupAction = onSuccess;
  $('#backupPinDesc').textContent = desc;
  $('#backupPinInput').value = '';
  $('#backupPinError').textContent = '';
  $('#backupPinModal').classList.remove('hidden');
  setTimeout(() => $('#backupPinInput').focus(), 50);
}

async function confirmBackupPin() {
  const pin = $('#backupPinInput').value.trim();
  if (pin !== BACKUP_SECRET_CODE) {
    $('#backupPinError').textContent = 'Mot de passe incorrect.';
    $('#backupPinInput').value = '';
    $('#backupPinInput').focus();
    return;
  }
  const fn = pendingBackupAction;
  pendingBackupAction = null;
  $('#backupPinModal').classList.add('hidden');
  if (fn) await fn();
}

$('#closeBackupPinModal').onclick = () => { pendingBackupAction = null; $('#backupPinModal').classList.add('hidden'); };
$('#cancelBackupPinBtn').onclick = () => { pendingBackupAction = null; $('#backupPinModal').classList.add('hidden'); };
$('#confirmBackupPinBtn').onclick = confirmBackupPin;
$('#backupPinInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') confirmBackupPin();
});

$('#backupExportBtn').onclick = () => {
  openBackupPinModal('Saisissez le mot de passe pour télécharger la sauvegarde complète.', () => {
    const dateStr = new Date().toISOString().slice(0, 10);
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sauvegarde_recettes_en_famille_${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    $('#backupStatus').textContent = `✅ Sauvegarde téléchargée (${state.recipes.length} recettes, ${state.profiles.length} profils) !`;
  });
};

$('#backupRestoreInput').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
    if (!parsed || !Array.isArray(parsed.recipes) || !Array.isArray(parsed.profiles)) {
      $('#backupStatus').textContent = '❌ Ce fichier ne ressemble pas à une sauvegarde complète valide.';
      return;
    }
  } catch (err) {
    $('#backupStatus').textContent = `❌ Erreur : ${err.message}`;
    return;
  }
  openBackupPinModal('Saisissez le mot de passe pour restaurer cette sauvegarde (remplacera les données actuelles).', async () => {
    state = parsed;
    await persistState();
    renderAll();
    $('#backupStatus').textContent = `✅ Sauvegarde restaurée (${state.recipes.length} recettes) !`;
    showToast('✅ Sauvegarde complète restaurée !');
  });
};

$('#importFileInput').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  $('#importFileStatus').textContent = `⏳ Lecture de ${file.name}...`;
  if (file.name.toLowerCase().endsWith('.json')) {
    const text = await file.text();
    try {
      const count = await importFromJsonText(text, file.name);
      $('#importFileStatus').textContent = `✅ ${count} recette(s) importée(s) depuis ${file.name} !`;
    } catch (err) {
      $('#importFileStatus').textContent = `❌ JSON invalide : ${err.message}`;
    }
    e.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = async () => {
    const b64 = String(reader.result).split(',')[1];
    const res = await apiFetch('/api/import-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: file.name, dataBase64: b64 })
    });
    const data = await res.json();
    if (data.error) {
      $('#importFileStatus').textContent = `❌ ${data.error}`;
      return;
    }
    $('#importFileStatus').textContent = '✅ Fichier analysé !';
    await addDraftAndEdit(data.recipe);
  };
  reader.readAsDataURL(file);
  e.target.value = '';
};

$('#importPasteBtn').onclick = async () => {
  const txt = $('#importPasteArea').value.trim();
  if (!txt) return;
  if (txt.startsWith('{') || txt.startsWith('[') || txt.startsWith('```')) {
    try {
      await importFromJsonText(txt, 'Texte JSON collé');
      $('#importPasteArea').value = '';
      return;
    } catch (err) {
      showToast(`❌ JSON invalide : ${err.message}`);
      return;
    }
  }
  const b64 = btoa(unescape(encodeURIComponent(txt)));
  const res = await apiFetch('/api/import-file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: 'texte_colle.txt', dataBase64: b64 })
  });
  const data = await res.json();
  if (data.recipe) await addDraftAndEdit(data.recipe);
};

$('#newBlankBtn').onclick = async () => {
  await addDraftAndEdit({
    id: `rec-${Date.now()}`,
    title: 'Mon Fraisier (ou nouvelle recette)',
    category: 'Desserts',
    sourceFile: 'Création manuelle',
    photo: '',
    emoji: '🍓',
    baseServings: 6,
    servingsUnit: 'parts',
    baseEggs: 4,
    eggLabel: 'œufs',
    prepMinutes: 30,
    restMinutes: 120,
    cookMinutes: 25,
    equipment: ['Cercle à pâtisserie', 'Batteur électrique'],
    ingredients: [
      { group: 'Génoise', name: 'Œufs', key: 'oeuf', qty: 4, unit: 'pièces', icon: '🥚', isEgg: true },
      { group: 'Génoise', name: 'Sucre', key: 'sucre', qty: 120, unit: 'g', icon: '🍚', isEgg: false },
      { group: 'Génoise', name: 'Farine', key: 'farine', qty: 120, unit: 'g', icon: '🌾', isEgg: false },
      { group: 'Garniture', name: 'Fraises', key: 'fruits', qty: 500, unit: 'g', icon: '🍓', isEgg: false }
    ],
    steps: ['Préparer la génoise.', 'Préparer la crème mousseline.', 'Monter le fraisier avec les fraises coupées en deux sur le pourtour.'],
    notes: 'Exemple pré-rempli à personnaliser !',
    labels: ['À tester'],
    familyNotes: []
  });
};

$('#closeRecipeModal').onclick = () => attemptExitEdit('close-modal');
$('#closeShareModal').onclick = () => $('#shareModal').classList.add('hidden');
$('#closeNotifModal').onclick = () => $('#notifModal').classList.add('hidden');
$('#closeProfileModal').onclick = () => $('#profileModal').classList.add('hidden');

$('#unsavedSaveExitBtn').onclick = async () => {
  const action = ui.pendingEditExit || 'close-modal';
  await saveCurrentRecipeEdits();
  $('#unsavedModal').classList.add('hidden');
  renderAll();
  executeEditExit(action);
};

$('#unsavedDiscardExitBtn').onclick = () => {
  const action = ui.pendingEditExit || 'close-modal';
  $('#unsavedModal').classList.add('hidden');
  executeEditExit(action);
};

$('#unsavedCancelBtn').onclick = () => {
  ui.pendingEditExit = null;
  $('#unsavedModal').classList.add('hidden');
};

$$('.modal-backdrop').forEach((backdrop) => {
  backdrop.addEventListener('click', (e) => {
    if (e.target !== backdrop) return;
    if (backdrop.id === 'recipeModal') {
      attemptExitEdit('close-modal');
    } else if (backdrop.id === 'unsavedModal') {
      ui.pendingEditExit = null;
      backdrop.classList.add('hidden');
    } else {
      backdrop.classList.add('hidden');
    }
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('#photoLightboxModal').classList.contains('hidden')) {
    $('#photoLightboxModal').classList.add('hidden');
    return;
  }
  if (!$('#backupPinModal').classList.contains('hidden')) {
    pendingBackupAction = null;
    $('#backupPinModal').classList.add('hidden');
    return;
  }
  if (!$('#deleteRecipeModal').classList.contains('hidden')) {
    $('#deleteRecipeModal').classList.add('hidden');
    return;
  }
  if (!$('#photoCropModal').classList.contains('hidden')) {
    $('#photoCropModal').classList.add('hidden');
    return;
  }
  if (!$('#unsavedModal').classList.contains('hidden')) {
    ui.pendingEditExit = null;
    $('#unsavedModal').classList.add('hidden');
    return;
  }
  for (const id of ['#profileModal', '#notifModal', '#shareModal']) {
    const el = $(id);
    if (el && !el.classList.contains('hidden')) {
      el.classList.add('hidden');
      return;
    }
  }
  if (!$('#recipeModal').classList.contains('hidden')) {
    attemptExitEdit('close-modal');
  }
});

$('#sendShareBtn').onclick = sendShareNotifications;
$('#notifBtn').onclick = openNotifModal;

let profileModalState = { mode: 'create', targetId: null, avatarImg: '', pendingDataUrl: '' };

function syncProfileModalPreview() {
  const preview = $('#profileModalPreview');
  const src = profileModalState.pendingDataUrl || profileModalState.avatarImg;
  if (src) {
    preview.innerHTML = `<img src="${esc(src)}" alt="Aperçu avatar" />`;
    $('#profileClearPhotoBtn').classList.remove('hidden');
  } else {
    preview.textContent = ui.newProfileEmoji;
    $('#profileClearPhotoBtn').classList.add('hidden');
  }
}

function openProfileModal(mode, targetProfile = null) {
  profileModalState = {
    mode,
    targetId: targetProfile ? targetProfile.id : null,
    avatarImg: targetProfile ? (targetProfile.avatarImg || '') : '',
    pendingDataUrl: ''
  };
  if (mode === 'edit' && targetProfile) {
    $('#profileModalTitle').textContent = `✏️ Personnaliser le profil (${targetProfile.name})`;
    $('#newProfileName').value = targetProfile.name;
    ui.newProfileEmoji = targetProfile.avatar || '🍰';
    $('#saveNewProfileBtn').textContent = '💾 Enregistrer le profil';
  } else {
    $('#profileModalTitle').textContent = '👤 Ajouter un membre de la famille';
    $('#newProfileName').value = '';
    ui.newProfileEmoji = '🍰';
    $('#saveNewProfileBtn').textContent = 'Créer le profil';
  }
  $$('#profileEmojiPicker .emoji-opt').forEach((b) => {
    b.classList.toggle('active', b.dataset.emoji === ui.newProfileEmoji);
  });
  syncProfileModalPreview();
  $('#profileModal').classList.remove('hidden');
}

$('#addProfileBtn').onclick = () => openProfileModal('create', null);
$('#editProfileAvatarBtn').onclick = () => openProfileModal('edit', activeProfile());

$$('#profileEmojiPicker .emoji-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    ui.newProfileEmoji = btn.dataset.emoji;
    profileModalState.pendingDataUrl = '';
    profileModalState.avatarImg = '';
    syncProfileModalPreview();
  });
});

$('#profileClearPhotoBtn').onclick = () => {
  profileModalState.pendingDataUrl = '';
  profileModalState.avatarImg = '';
  syncProfileModalPreview();
};

$('#profilePhotoInput').onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
      profileModalState.pendingDataUrl = canvas.toDataURL('image/jpeg', 0.9);
      syncProfileModalPreview();
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
  e.target.value = '';
};

$('#saveNewProfileBtn').onclick = async () => {
  const name = $('#newProfileName').value.trim();
  if (!name) return;

  let finalAvatarImg = profileModalState.avatarImg;
  if (profileModalState.pendingDataUrl) {
    const resp = await apiFetch('/api/upload-photo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: `avatar_${Date.now()}.jpg`, dataUrl: profileModalState.pendingDataUrl })
    });
    const out = await resp.json();
    if (out.url) finalAvatarImg = out.url;
  }

  if (profileModalState.mode === 'edit' && profileModalState.targetId) {
    const target = state.profiles.find((p) => p.id === profileModalState.targetId);
    if (target) {
      target.name = name;
      target.avatar = ui.newProfileEmoji;
      target.avatarImg = finalAvatarImg;
    }
    await persistState();
    $('#profileModal').classList.add('hidden');
    renderAll();
    showToast(`✓ Profil ${name} mis à jour !`);
    return;
  }

  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now().toString().slice(-4);
  state.profiles.push({
    id,
    name,
    avatar: ui.newProfileEmoji,
    avatarImg: finalAvatarImg,
    color: '#C85A32',
    savedIds: []
  });
  state.activeProfileId = id;
  await persistState();
  $('#newProfileName').value = '';
  $('#profileModal').classList.add('hidden');
  renderAll();
  showToast(`Profil ${name} créé !`);
};

// PWA SERVICE WORKER & WEB PUSH
let swRegistration = null;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    swRegistration = reg;
  }).catch(() => {});
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

$('#enablePushBtn').onclick = async () => {
  const statusEl = $('#pushStatusMsg');
  if (!('Notification' in window) || !('PushManager' in window)) {
    statusEl.textContent = "Sur iPhone/iPad, installez d'abord l'appli sur l'écran d'accueil (Partager → Sur l'écran d'accueil) puis activez les notifications.";
    return;
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      statusEl.textContent = 'Permission refusée par le navigateur.';
      return;
    }
    const reg = swRegistration || await navigator.serviceWorker.ready;
    const keyRes = await apiFetch('/api/push/public-key');
    const keyData = await keyRes.json();
    if (!keyData.enabled || !keyData.publicKey) {
      statusEl.textContent = 'Push serveur non configuré.';
      return;
    }
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyData.publicKey)
    });
    await apiFetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId: state.activeProfileId, subscription: sub.toJSON() })
    });
    statusEl.textContent = `✅ Notifications push activées pour ${activeProfile().name} !`;
  } catch (err) {
    statusEl.textContent = `Impossible d'activer en local HTTP : ${err.message} (fonctionne en HTTPS une fois hébergé).`;
  }
};

// PIN LOCK & SETTINGS
$('#pinUnlockBtn').onclick = async () => {
  const pin = $('#pinUnlockInput').value.trim();
  const res = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin })
  });
  if (!res.ok) {
    $('#pinUnlockError').textContent = 'Code incorrect.';
    return;
  }
  localStorage.setItem('familyPin', pin);
  $('#pinUnlockError').textContent = '';
  $('#pinUnlockInput').value = '';
  $('#pinLockModal').classList.add('hidden');
  fetchState();
};

$('#pinSettingsBtn').onclick = async () => {
  const authRes = await fetch('/api/auth/status');
  const auth = await authRes.json();
  $('#pinSettingsStatus').textContent = auth.envLocked
    ? 'Code géré par le serveur (variable FAMILY_PIN).'
    : (auth.pinEnabled ? 'Statut : un code familial est actuellement actif.' : 'Statut : aucun code actif (accès libre).');
  $('#pinNewInput').value = '';
  $('#pinSettingsModal').classList.remove('hidden');
};

$('#closePinSettingsModal').onclick = () => $('#pinSettingsModal').classList.add('hidden');

$('#pinSaveBtn').onclick = async () => {
  const newPin = $('#pinNewInput').value.trim();
  const res = await apiFetch('/api/auth/set-pin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ newPin })
  });
  const data = await res.json();
  if (!res.ok) {
    $('#pinSettingsStatus').textContent = `❌ ${data.error || 'Erreur'}`;
    return;
  }
  if (newPin) localStorage.setItem('familyPin', newPin);
  else localStorage.removeItem('familyPin');
  $('#pinSettingsModal').classList.add('hidden');
  showToast(newPin ? '🔒 Code secret familial activé !' : '🔓 Code secret désactivé.');
};

// DELETE RECIPE WITH SECRET CODE
const DELETE_SECRET_CODE = '2012';

function openDeleteRecipeModal(recipeId) {
  const r = state.recipes.find((x) => x.id === recipeId);
  if (!r) return;
  ui.deleteRecipeId = recipeId;
  $('#deleteRecipeTitle').textContent = `Recette : ${r.title}`;
  $('#deletePinInput').value = '';
  $('#deletePinError').textContent = '';
  $('#deleteRecipeModal').classList.remove('hidden');
  setTimeout(() => $('#deletePinInput').focus(), 50);
}

async function confirmDeleteRecipe() {
  const pin = $('#deletePinInput').value.trim();
  if (pin !== DELETE_SECRET_CODE) {
    $('#deletePinError').textContent = 'Code incorrect.';
    $('#deletePinInput').value = '';
    $('#deletePinInput').focus();
    return;
  }
  const targetId = ui.deleteRecipeId;
  state.recipes = state.recipes.filter((r) => r.id !== targetId);
  for (const p of state.profiles) {
    p.savedIds = (p.savedIds || []).filter((id) => id !== targetId);
  }
  state.notifications = (state.notifications || []).filter((n) => n.recipeId !== targetId);
  await persistState();
  $('#deleteRecipeModal').classList.add('hidden');
  if (ui.activeRecipeId === targetId) {
    ui.activeRecipeId = null;
    $('#recipeModal').classList.add('hidden');
  }
  renderAll();
  showToast('🗑️ Recette supprimée !');
}

$('#closeDeleteRecipeModal').onclick = () => $('#deleteRecipeModal').classList.add('hidden');
$('#cancelDeleteRecipeBtn').onclick = () => $('#deleteRecipeModal').classList.add('hidden');
$('#confirmDeleteRecipeBtn').onclick = confirmDeleteRecipe;
$('#deletePinInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') confirmDeleteRecipe();
});

$('#closeLightboxModal').onclick = () => $('#photoLightboxModal').classList.add('hidden');

function pdfSafeText(str) {
  return String(str ?? '')
    .replace(/œ/g, 'oe').replace(/Œ/g, 'OE')
    .replace(/æ/g, 'ae').replace(/Æ/g, 'AE')
    .replace(/’/g, "'").replace(/–|—/g, '-')
    .replace(/[^\x20-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadImageAsDataUrl(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        const maxW = 900;
        const scale = Math.min(1, maxW / img.naturalWidth);
        c.width = Math.round(img.naturalWidth * scale);
        c.height = Math.round(img.naturalHeight * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve({ dataUrl: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height });
      } catch (_) {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function exportRecipePdf(r, scaleFactor = 1) {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    showToast('❌ Module PDF non chargé (vérifiez votre connexion Internet).');
    return;
  }
  showToast('⏳ Création du PDF...');
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = 210;
  const margin = 16;
  const contentW = pageW - margin * 2;
  let y = 18;

  const checkPage = (needed = 10) => {
    if (y + needed > 282) {
      doc.addPage();
      y = 18;
    }
  };

  // Header band
  doc.setFillColor(200, 90, 50);
  doc.rect(0, 0, pageW, 12, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('RECETTES EN FAMILLE', margin, 8);
  doc.setTextColor(46, 30, 23);

  // Title
  y = 24;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  const titleLines = doc.splitTextToSize(pdfSafeText(r.title), contentW);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 8 + 2;

  // Meta line
  const author = profileById(r.authorId);
  const scaledServings = Math.max(1, Math.round(r.baseServings * scaleFactor));
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(110, 95, 85);
  const metaParts = [
    pdfSafeText(r.category),
    `Par ${pdfSafeText(author.name)}`,
    `${scaledServings} ${pdfSafeText(r.servingsUnit || 'parts')}`
  ];
  if (scaleFactor !== 1) metaParts.push(`(ratio x${formatQty(scaleFactor).replace(',', '.')})`);
  doc.text(metaParts.join('  |  '), margin, y);
  y += 6;

  // Times line
  const timesTxt = `Preparation : ${formatDuration(r.prepMinutes)}   |   Repos : ${formatDuration(r.restMinutes)}   |   Cuisson : ${formatDuration(r.cookMinutes)}`;
  doc.setTextColor(46, 30, 23);
  doc.setFont('helvetica', 'bold');
  doc.text(pdfSafeText(timesTxt), margin, y);
  y += 8;

  // Photo if available
  if (r.photo) {
    const imgInfo = await loadImageAsDataUrl(r.photo);
    if (imgInfo) {
      const imgW = Math.min(contentW, 130);
      const imgH = (imgW * imgInfo.h) / imgInfo.w;
      checkPage(imgH + 6);
      doc.addImage(imgInfo.dataUrl, 'JPEG', margin, y, imgW, imgH);
      y += imgH + 8;
    }
  }

  // Ingredients
  checkPage(16);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(200, 90, 50);
  doc.text('Ingredients', margin, y);
  y += 6;
  doc.setTextColor(46, 30, 23);

  const groups = {};
  for (const ing of r.ingredients) {
    const g = ing.group || 'Ingrédients';
    if (!groups[g]) groups[g] = [];
    groups[g].push(ing);
  }
  for (const [gName, items] of Object.entries(groups)) {
    checkPage(10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(pdfSafeText(gName), margin, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    for (const ing of items) {
      checkPage(6);
      const line = `- ${formatQty(ing.qty * scaleFactor)} ${pdfSafeText(ing.unit)} ${pdfSafeText(ing.name)}`.trim();
      const wrapped = doc.splitTextToSize(line, contentW - 4);
      doc.text(wrapped, margin + 3, y);
      y += wrapped.length * 5;
    }
    y += 2;
  }

  // Equipment
  if (r.equipment && r.equipment.length) {
    y += 3;
    checkPage(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(200, 90, 50);
    doc.text('Materiel specifique', margin, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(46, 30, 23);
    const eqLines = doc.splitTextToSize(r.equipment.map((e) => `- ${pdfSafeText(e)}`).join('   '), contentW);
    doc.text(eqLines, margin + 2, y);
    y += eqLines.length * 5 + 4;
  }

  // Steps
  checkPage(16);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(200, 90, 50);
  doc.text('Preparation', margin, y);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(46, 30, 23);

  r.steps.forEach((st, idx) => {
    const wrapped = doc.splitTextToSize(`${idx + 1}. ${pdfSafeText(st)}`, contentW - 2);
    checkPage(wrapped.length * 5.5 + 3);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 5.5 + 2.5;
  });

  if (r.notes) {
    y += 3;
    checkPage(12);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 88, 80);
    const nLines = doc.splitTextToSize(`Notes : ${pdfSafeText(r.notes)}`, contentW);
    doc.text(nLines, margin, y);
  }

  const safeFile = pdfSafeText(r.title).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'recette';
  const fileName = `${safeFile}.pdf`;
  const pdfBlob = doc.output('blob');
  const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

  if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
    try {
      await navigator.share({ files: [pdfFile], title: r.title, text: `Voici la recette : ${r.title}` });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  doc.save(fileName);
  showToast(`📄 PDF téléchargé : ${fileName}`);
}

fetchState();
