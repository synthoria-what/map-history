// Main application file - orchestrates all modules
import { AuthManager } from './modules/auth.js';
import { PlacesManager } from './modules/places.js';
import { api } from './modules/api.js';
import { showToast, LocalStorage } from './modules/ui.js';

// Global app state
window.appState = {
  currentPage: 'map',
  currentLayer: 'today',
  currentPlaceId: null,
  currentEditingPlace: null,
  activeFilter: 'all',
  user: null,
  places: [],
  favorites: [],
  map: null,
  placemarks: {},
  isAddingPlace: false
};

// Afisha events (illustrative placeholders, not confirmed schedules)
const AFISHA_EVENTS = [
  {
    id: 'evt1', category: 'music', categoryName: 'Музыка',
    title: 'Концерт симфонического оркестра', date: '2027-10-15T19:00:00',
    venue: 'Челябинский театр драмы им. Наума Орлова',
    description: 'Вечер классической музыки: Чайковский и Рахманинов.',
    price: 'от 500 ₽', placeId: 'theatre'
  },
  {
    id: 'evt2', category: 'exhibitions', categoryName: 'Выставки',
    title: 'Выставка «Искусство Урала»', date: '2027-10-17T12:00:00',
    venue: 'Челябинский музей изобразительных искусств',
    description: 'Работы местных художников, посвящённые истории города.',
    price: 'Бесплатно', placeId: 'kirovka'
  },
  {
    id: 'evt3', category: 'theatre', categoryName: 'Театр',
    title: 'Спектакль «Гроза»', date: '2027-10-20T19:00:00',
    venue: 'Молодёжный театр',
    description: 'Классическая пьеса Островского в современной постановке.',
    price: 'от 800 ₽', placeId: 'theatre'
  },
  {
    id: 'evt4', category: 'workshops', categoryName: 'Мастер-классы',
    title: 'Мастер-класс по керамике', date: '2027-10-22T15:00:00',
    venue: 'Кластер «Кировка»',
    description: 'Создайте керамическую работу под руководством мастера.',
    price: 'от 300 ₽', placeId: 'kirovka'
  },
  {
    id: 'evt5', category: 'festivals', categoryName: 'Фестивали',
    title: 'Фестиваль уличных искусств', date: '2027-10-25T14:00:00',
    venue: 'Набережная реки Миасс',
    description: 'Стрит-арт, танцы и живая музыка на набережной.',
    price: 'Бесплатно', placeId: 'miass'
  },
  {
    id: 'evt6', category: 'tours', categoryName: 'Экскурсии',
    title: 'Экскурсия «Старый Челябинск»', date: '2027-10-28T11:00:00',
    venue: 'Кластер «Кировка»',
    description: 'Пешеходная экскурсия по историческому центру.',
    price: 'от 200 ₽', placeId: 'kirovka'
  }
];

let afishaCategory = 'all';

// Managers
let authManager, placesManager;

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', async () => {
  authManager = new AuthManager(window.appState);
  placesManager = new PlacesManager(window.appState);

  window.authManager = authManager;
  window.placesManager = placesManager;

  await authManager.checkAuth();

  initMap();

  await placesManager.loadPlaces();
  await loadFavorites();

  setupNavigation();
  setupSidebar();
  setupLayerToggle();
  setupAfisha();

  renderPage(window.appState.currentPage);
});

// === MAP INITIALIZATION ===

function initMap() {
  if (typeof ymaps === 'undefined') {
    console.error('Yandex Maps not loaded');
    return;
  }

  ymaps.ready(() => {
    window.appState.map = new ymaps.Map('map', {
      center: [55.1644, 61.4388],
      zoom: 13,
      controls: ['zoomControl', 'typeSelector', 'fullscreenControl']
    });

    placesManager.updateMapMarkers();
  });
}

// === NAVIGATION ===

function setupNavigation() {
  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.addEventListener('click', () => navigateTo(tab.dataset.nav));
  });
}

window.navigateTo = function (page) {
  window.appState.currentPage = page;

  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.nav === page);
  });

  document.querySelector('.workspace')?.style.setProperty('display', 'none');
  document.getElementById('afishaPage')?.style.setProperty('display', 'none');
  document.getElementById('routesPage')?.style.setProperty('display', 'none');
  document.getElementById('favoritesPage')?.style.setProperty('display', 'none');
  document.getElementById('myPlacesPage')?.style.setProperty('display', 'none');

  renderPage(page);
};

function renderPage(page) {
  if (page === 'map') {
    document.querySelector('.workspace')?.style.setProperty('display', 'flex');
  } else if (page === 'afisha') {
    document.getElementById('afishaPage')?.style.setProperty('display', 'block');
    renderAfishaPage();
  } else if (page === 'routes') {
    document.getElementById('routesPage')?.style.setProperty('display', 'block');
  } else if (page === 'favorites') {
    document.getElementById('favoritesPage')?.style.setProperty('display', 'block');
    renderFavoritesPage();
  } else if (page === 'my-places') {
    document.getElementById('myPlacesPage')?.style.setProperty('display', 'block');
    placesManager.loadMyPlaces();
  }
}

// === SIDEBAR ===

function setupSidebar() {
  document.querySelectorAll('.sidebar .filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sidebar .filter-pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      window.appState.activeFilter = btn.dataset.filter;
      placesManager.loadPlaces();
    });
  });

  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.addEventListener('input', debounce(async () => {
      const places = await api.places.getAll(
        window.appState.activeFilter === 'all' ? null : window.appState.activeFilter,
        searchInput.value
      );
      window.appState.places = places;
      placesManager.renderPlacesList();
    }, 300));
  }
}

function debounce(func, wait) {
  let timeout;
  return function (...args) {
    clearTimeout(timeout);
    timeout = setTimeout(() => func.apply(this, args), wait);
  };
}

// === LAYER TOGGLE (today / history) ===

function setupLayerToggle() {
  document.getElementById('btnLayerToday')?.addEventListener('click', () => setLayer('today'));
  document.getElementById('btnLayerHistory')?.addEventListener('click', () => setLayer('history'));
  document.getElementById('cardTabToday')?.addEventListener('click', () => setLayer('today'));
  document.getElementById('cardTabHistory')?.addEventListener('click', () => setLayer('history'));
}

function setLayer(layer) {
  const state = window.appState;
  state.currentLayer = layer;
  const isHistory = layer === 'history';

  document.getElementById('mapStage')?.classList.toggle('mode-history', isHistory);

  const btnToday = document.getElementById('btnLayerToday');
  const btnHistory = document.getElementById('btnLayerHistory');
  btnToday?.classList.toggle('active-today', !isHistory);
  btnHistory?.classList.toggle('active-history', isHistory);
  btnToday?.setAttribute('aria-selected', String(!isHistory));
  btnHistory?.setAttribute('aria-selected', String(isHistory));

  const cardToday = document.getElementById('cardTabToday');
  const cardHistory = document.getElementById('cardTabHistory');
  cardToday?.classList.toggle('active-today', !isHistory);
  cardHistory?.classList.toggle('active-history', isHistory);
  cardToday?.setAttribute('aria-selected', String(!isHistory));
  cardHistory?.setAttribute('aria-selected', String(isHistory));

  document.getElementById('cardActionBtn')?.classList.toggle('history-btn', isHistory);

  placesManager.renderPlacesList();
  if (state.currentPlaceId) placesManager.renderPlaceCard();
}

window.setLayer = setLayer;

// === FAVORITES ===

async function loadFavorites() {
  if (window.appState.user) {
    // Server rows look like { place_id, place_type }; keep plain ids
    const rows = await api.favorites.getAll();
    window.appState.favorites = rows.map(r => r.place_id ?? r.placeId);
  } else {
    window.appState.favorites = LocalStorage.get('favorites', []);
  }
}

async function toggleFavorite(placeId) {
  const favorites = window.appState.favorites;
  const isFavorite = favorites.includes(placeId);

  if (window.appState.user) {
    if (isFavorite) {
      await api.favorites.remove(placeId);
    } else {
      await api.favorites.add(placeId);
    }
  }

  const next = isFavorite
    ? favorites.filter(id => id !== placeId)
    : [...favorites, placeId];

  window.appState.favorites = next;
  if (!window.appState.user) LocalStorage.set('favorites', next);

  showToast(isFavorite ? 'Удалено из избранного' : 'Добавлено в избранное');
  renderFavoritesPage();
}

window.toggleFavorite = toggleFavorite;

function renderFavoritesPage() {
  const emptyState = document.getElementById('favoritesEmpty');
  const grid = document.getElementById('favoritesGrid');
  if (!emptyState || !grid) return;

  const favoritePlaces = window.appState.places.filter(p =>
    window.appState.favorites.includes(p.id)
  );

  if (favoritePlaces.length === 0) {
    emptyState.style.display = 'block';
    grid.style.display = 'none';
    return;
  }

  emptyState.style.display = 'none';
  grid.style.display = 'grid';
  grid.innerHTML = favoritePlaces.map(place => `
    <div class="my-place-card">
      <div class="my-place-card-header">
        <h3 class="my-place-card-title">${escapeText(place.title)}</h3>
      </div>
      <div class="my-place-card-address">${escapeText(place.address)}</div>
      <div class="my-place-card-desc">${escapeText((place.today?.desc || '').slice(0, 120))}</div>
      <div class="my-place-card-footer">
        <button class="btn-secondary" onclick="showPlaceOnMap('${place.id}')">Показать на карте</button>
        <button class="btn-icon" onclick="toggleFavorite('${place.id}')" title="Убрать из избранного">✕</button>
      </div>
    </div>
  `).join('');
}

// === AFISHA PAGE ===

function setupAfisha() {
  document.querySelectorAll('.afisha-controls .filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.afisha-controls .filter-pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      afishaCategory = btn.dataset.category;
      renderAfishaPage();
    });
  });
}

function renderAfishaPage() {
  const grid = document.getElementById('eventsGrid');
  if (!grid) return;

  const events = AFISHA_EVENTS.filter(e =>
    afishaCategory === 'all' || e.category === afishaCategory
  );

  if (events.length === 0) {
    grid.innerHTML = '<p class="page-subtitle">В этой категории пока нет событий</p>';
    return;
  }

  grid.innerHTML = events.map(e => `
    <article class="event-card">
      <div class="event-image-wrap">
        <span class="event-category-badge">${e.categoryName}</span>
      </div>
      <div class="event-card-content">
        <h3 class="event-card-title">${e.title}</h3>
        <div class="event-card-datetime">${formatDate(e.date)} · ${formatTime(e.date)}</div>
        <div class="event-card-venue">${e.venue}</div>
        <p class="event-card-desc">${e.description}</p>
        <div class="event-card-footer">
          <span class="event-price">${e.price}</span>
          <a href="#" class="event-map-link" data-place="${e.placeId}">Показать на карте</a>
        </div>
      </div>
    </article>
  `).join('');

  grid.querySelectorAll('.event-map-link').forEach(link => {
    link.addEventListener('click', (ev) => {
      ev.preventDefault();
      showPlaceOnMap(link.dataset.place);
    });
  });
}

// Opens the map on a place and shows its card
function showPlaceOnMap(placeId) {
  window.appState.currentPlaceId = placeId;
  window.navigateTo('map');

  const place = window.appState.places.find(p => p.id === placeId);
  if (place && window.appState.map) {
    window.appState.map.setCenter(place.coords, 16);
  }

  placesManager.renderPlacesList();
  placesManager.renderPlaceCard();
}

window.showPlaceOnMap = showPlaceOnMap;

function formatDate(dateStr) {
  const date = new Date(dateStr);
  const months = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  return `${date.getDate()} ${months[date.getMonth()]}`;
}

function formatTime(dateStr) {
  const date = new Date(dateStr);
  return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
}

function escapeText(text) {
  const div = document.createElement('div');
  div.textContent = text ?? '';
  return div.innerHTML;
}
