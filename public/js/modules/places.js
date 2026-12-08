// Places management module
import { api } from './api.js';
import { showToast } from './ui.js';

export class PlacesManager {
  constructor(state) {
    this.state = state;
    this.mapClickListener = null;
    this.currentMarker = null;
    this.setupEventListeners();
  }

  setupEventListeners() {
    document.getElementById('btnAddPlace')?.addEventListener('click', () => this.openModal());
    document.getElementById('placeForm')?.addEventListener('submit', (e) => this.handleSave(e));

    // Обновление маркера при изменении координат вручную
    document.getElementById('placeLat')?.addEventListener('change', () => this.updateMarkerFromInput());
    document.getElementById('placeLon')?.addEventListener('change', () => this.updateMarkerFromInput());
  }

  setupMapClickListener() {
    // Ensure map is ready
    if (!this.state.map || !window.ymaps) {
      // Retry after a short delay
      setTimeout(() => this.setupMapClickListener(), 100);
      return;
    }

    if (this.mapClickListener) return;

    this.mapClickListener = (e) => {
      const coords = e.get('coords');
      this.setCoordinates(coords[0], coords[1]);
      showToast(`✓ Координаты установлены: ${coords[0].toFixed(4)}, ${coords[1].toFixed(4)}`);
    };

    this.state.map.events.add('click', this.mapClickListener);

    // Добавить визуальный индикатор
    const mapStage = document.querySelector('.map-stage');
    if (mapStage) {
      mapStage.classList.add('selecting-coords');
      mapStage.style.cursor = 'crosshair';
    }
  }

  removeMapClickListener() {
    if (!this.state.map || !this.mapClickListener) return;
    this.state.map.events.remove('click', this.mapClickListener);
    this.mapClickListener = null;

    // Убрать визуальный индикатор
    const mapStage = document.querySelector('.map-stage');
    if (mapStage) {
      mapStage.classList.remove('selecting-coords');
      mapStage.style.cursor = '';
    }
  }

  setCoordinates(lat, lon) {
    document.getElementById('placeLat').value = lat.toFixed(6);
    document.getElementById('placeLon').value = lon.toFixed(6);
    this.updateMarkerFromInput();
  }

  updateMarkerFromInput() {
    const lat = parseFloat(document.getElementById('placeLat').value);
    const lon = parseFloat(document.getElementById('placeLon').value);

    if (isNaN(lat) || isNaN(lon)) return;

    // Удалить старый маркер
    if (this.currentMarker && this.state.map) {
      this.state.map.geoObjects.remove(this.currentMarker);
    }

    // Добавить новый маркер
    if (this.state.map && window.ymaps) {
      this.currentMarker = new ymaps.Placemark([lat, lon], {
        balloonContent: 'Новая метка'
      }, {
        preset: 'islands#greenIcon',
        iconColor: '#648276'
      });

      this.state.map.geoObjects.add(this.currentMarker);
      this.state.map.setCenter([lat, lon], 16);
    }
  }

  removeMarker() {
    if (this.currentMarker && this.state.map) {
      this.state.map.geoObjects.remove(this.currentMarker);
      this.currentMarker = null;
    }
  }

  async loadPlaces() {
    const places = await api.places.getAll(
      this.state.activeFilter === 'all' ? null : this.state.activeFilter,
      null
    );

    this.state.places = places;
    this.renderPlacesList();
    this.updateMapMarkers();
  }

  renderPlacesList() {
    const listEl = document.getElementById('placeList');
    const countEl = document.getElementById('placesCount');

    if (!listEl) return;

    countEl.textContent = this.state.places.length;

    listEl.innerHTML = this.state.places.map(place => `
      <button class="place-item ${place.id === this.state.currentPlaceId ? 'active' : ''}"
              data-id="${place.id}"
              onclick="selectPlace('${place.id}')">
        <span class="place-dot"></span>
        <div class="place-item-info">
          <div class="place-item-title">${place.shortTitle || place.title}</div>
          <div class="place-item-meta">${place.address}</div>
          ${place.today?.badge ? `<span class="place-item-tag">${place.today.badge}</span>` : ''}
        </div>
      </button>
    `).join('');
  }

  updateMapMarkers() {
    if (!this.state.map || !window.ymaps) return;

    // Clear existing markers
    Object.values(this.state.placemarks).forEach(pm => this.state.map.geoObjects.remove(pm));
    this.state.placemarks = {};

    // Add markers for all places
    this.state.places.forEach(place => {
      const placemark = new ymaps.Placemark(place.coords, {
        balloonContent: `<strong>${place.title}</strong><br>${place.address}`
      }, {
        preset: 'islands#redIcon',
        iconColor: place.type === 'user' ? '#659e8d' : '#e9673f'
      });

      placemark.events.add('click', () => {
        this.state.currentPlaceId = place.id;
        this.renderPlaceCard();
      });

      this.state.map.geoObjects.add(placemark);
      this.state.placemarks[place.id] = placemark;
    });
  }

  renderPlaceCard() {
    const place = this.state.places.find(p => p.id === this.state.currentPlaceId);
    if (!place) return;

    const card = document.getElementById('floatingCard');
    if (!card) return;
    card.style.display = 'block';

    const layer = this.state.currentLayer; // 'today' or 'history'
    const data = place[layer];

    document.getElementById('cardTitle').textContent = place.title;
    document.getElementById('cardAddress').textContent = place.address;
    document.getElementById('cardEraBadge').textContent = data?.badge || '';
    document.getElementById('cardDesc').textContent = data?.desc || '';
    this.renderCardPhoto(place, layer);

    // Update active state in sidebar
    document.querySelectorAll('.place-item').forEach(item => {
      item.classList.toggle('active', item.dataset.id === place.id);
    });
  }

  // Photo for the card: the layer decides which picture (today or history)
  renderCardPhoto(place, layer) {
    const img = document.getElementById('cardPhoto');
    if (!img) return;

    const src = place.images?.[layer];
    if (src) {
      img.src = src;
      img.alt = place.title;
      img.hidden = false;
    } else {
      img.removeAttribute('src');
      img.alt = '';
      img.hidden = true;
    }
  }

  // Reads a chosen file from an <input type="file"> and uploads it; returns the URL or null
  async uploadIfChosen(inputId) {
    const file = document.getElementById(inputId)?.files?.[0];
    if (!file) return null;

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
      reader.readAsDataURL(file);
    });

    const response = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: dataUrl })
    });
    const json = await response.json();
    if (!response.ok) throw new Error(json.error || 'Ошибка загрузки изображения');
    return json.url;
  }

  openModal(placeData = null) {
    if (!this.state.user) {
      window.authManager?.openModal('login');
      return;
    }

    const modal = document.getElementById('placeModal');
    const title = document.getElementById('placeModalTitle');
    const submitBtn = document.getElementById('placeSubmitBtn');
    const deleteBtn = document.getElementById('placeDeleteBtn');
    const errorEl = document.getElementById('placeError');

    errorEl.textContent = '';

    if (placeData) {
      // Edit mode
      title.textContent = 'Редактировать метку';
      submitBtn.textContent = 'Сохранить изменения';
      deleteBtn.style.display = 'block';
      this.state.currentEditingPlace = placeData;

      document.getElementById('placeTitle').value = placeData.title;
      document.getElementById('placeShortTitle').value = placeData.shortTitle;
      document.getElementById('placeAddress').value = placeData.address;
      document.getElementById('placeLat').value = placeData.coords[0];
      document.getElementById('placeLon').value = placeData.coords[1];
      document.getElementById('placeCategory').value = placeData.category;
      document.getElementById('placeDescToday').value = placeData.today?.desc || '';
      document.getElementById('placeDescHistory').value = placeData.history?.desc || '';
      document.getElementById('placeIsPublic').checked = placeData.isPublic || false;

      this.updateMarkerFromInput();
      this.setupMapClickListener();
    } else {
      // Add mode
      title.textContent = 'Добавить метку';
      submitBtn.textContent = 'Добавить метку';
      deleteBtn.style.display = 'none';
      this.state.currentEditingPlace = null;

      document.getElementById('placeForm').reset();
      document.getElementById('placeLat').value = '55.1644';
      document.getElementById('placeLon').value = '61.4026';

      this.removeMarker();
      this.updateMarkerFromInput();
      this.setupMapClickListener();
    }

    modal.classList.add('open');
    this.state.isAddingPlace = true;

    if (this.state.map) {
      showToast('💡 Кликните на карту или введите координаты вручную');
    }
  }

  closeModal() {
    document.getElementById('placeModal').classList.remove('open');
    document.getElementById('placeForm').reset();
    document.getElementById('placeError').textContent = '';
    this.state.currentEditingPlace = null;
    this.state.isAddingPlace = false;

    // Отключить слушатель кликов на карте и удалить маркер
    this.removeMapClickListener();
    this.removeMarker();
  }

  async handleSave(e) {
    e.preventDefault();

    const placeData = {
      title: document.getElementById('placeTitle').value,
      shortTitle: document.getElementById('placeShortTitle').value,
      address: document.getElementById('placeAddress').value,
      lat: parseFloat(document.getElementById('placeLat').value),
      lon: parseFloat(document.getElementById('placeLon').value),
      category: document.getElementById('placeCategory').value,
      descriptionToday: document.getElementById('placeDescToday').value,
      descriptionHistory: document.getElementById('placeDescHistory').value,
      isPublic: document.getElementById('placeIsPublic').checked
    };

    try {
      const imageToday = await this.uploadIfChosen('placeImageToday');
      const imageHistory = await this.uploadIfChosen('placeImageHistory');
      if (imageToday) placeData.imageToday = imageToday;
      if (imageHistory) placeData.imageHistory = imageHistory;
    } catch (err) {
      document.getElementById('placeError').textContent = err.message;
      return;
    }

    const errorEl = document.getElementById('placeError');
    let result;

    if (this.state.currentEditingPlace) {
      result = await api.places.update(this.state.currentEditingPlace.id, placeData);
    } else {
      result = await api.places.create(placeData);
    }

    if (result.ok) {
      this.closeModal();
      showToast(this.state.currentEditingPlace ? 'Метка обновлена' : 'Метка добавлена');
      await this.loadPlaces();

      if (result.data.place) {
        this.state.currentPlaceId = result.data.place.id;
        this.renderPlaceCard();
      }
    } else {
      errorEl.textContent = result.data.error || 'Ошибка сохранения метки';
    }
  }

  async deletePlace(placeId) {
    if (!confirm('Вы уверены, что хотите удалить эту метку?')) {
      return;
    }

    const result = await api.places.delete(placeId);

    if (result.ok) {
      this.closeModal();
      showToast('Метка удалена');
      await this.loadPlaces();
      this.state.currentPlaceId = null;
    } else {
      document.getElementById('placeError').textContent = result.data.error || 'Ошибка удаления';
    }
  }

  async loadMyPlaces() {
    if (!this.state.user) {
      window.navigateTo('map');
      return;
    }

    const places = await api.places.getMy();
    const emptyState = document.getElementById('myPlacesEmpty');
    const grid = document.getElementById('myPlacesGrid');

    if (places.length === 0) {
      emptyState.style.display = 'block';
      grid.style.display = 'none';
    } else {
      emptyState.style.display = 'none';
      grid.style.display = 'grid';
      grid.innerHTML = places.map(place => `
        <div class="my-place-card" onclick="editPlaceFromCard('${place.id}')">
          <div class="my-place-card-header">
            <div>
              <h3 class="my-place-card-title">${place.title}</h3>
              <span class="place-badge ${place.isPublic ? '' : 'private'}">
                ${place.isPublic ? 'Публичная' : 'Приватная'}
              </span>
            </div>
          </div>
          <div class="my-place-card-address">${place.address}</div>
          <div class="my-place-card-desc">
            ${place.today?.desc ? place.today.desc.substring(0, 100) + (place.today.desc.length > 100 ? '...' : '') : 'Нет описания'}
          </div>
          <div class="my-place-card-footer">
            <span style="font-size: 12px; color: var(--ink-muted);">
              ${place.coords[0].toFixed(4)}, ${place.coords[1].toFixed(4)}
            </span>
            <div class="place-actions">
              <button class="btn-icon" onclick="showPlaceOnMap('${place.id}'); event.stopPropagation();" title="Показать на карте">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 21s-6-5.4-6-10a6 6 0 1 1 12 0c0 4.6-6 10-6 10z"></path>
                  <circle cx="12" cy="11" r="2"></circle>
                </svg>
              </button>
              <button class="btn-icon" onclick="editPlaceFromCard('${place.id}'); event.stopPropagation();" title="Редактировать">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                </svg>
              </button>
            </div>
          </div>
        </div>
      `).join('');
    }
  }
}

// Global functions for inline onclick
window.selectPlace = function(placeId) {
  if (window.appState) {
    window.appState.currentPlaceId = placeId;
    window.placesManager?.renderPlaceCard();

    // Pan map to the place
    const place = window.appState.places.find(p => p.id === placeId);
    if (place && window.appState.map) {
      window.appState.map.setCenter(place.coords, 16);
    }
  }
};

window.closePlaceModal = function() {
  window.placesManager?.closeModal();
};

window.deletePlaceConfirm = function() {
  if (window.appState?.currentEditingPlace) {
    window.placesManager?.deletePlace(window.appState.currentEditingPlace.id);
  }
};

window.editPlaceFromCard = function(placeId) {
  const place = window.appState?.places.find(p => p.id === placeId);
  if (place && place.userId === window.appState?.user?.id) {
    window.placesManager?.openModal(place);
  }
};

window.showPlaceOnMap = function(placeId) {
  window.navigateTo('map');
  setTimeout(() => {
    if (window.appState) {
      window.appState.currentPlaceId = placeId;
      const place = window.appState.places.find(p => p.id === placeId);
      if (place && window.appState.map) {
        window.appState.map.setCenter(place.coords, 16);
      }
      window.placesManager?.renderPlaceCard();
    }
  }, 300);
};

window.openPlaceModal = function() {
  window.placesManager?.openModal();
};
