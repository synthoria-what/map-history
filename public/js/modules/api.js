// API module - all HTTP requests
export const api = {
  // Auth endpoints
  auth: {
    async login(email, password) {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      return { ok: response.ok, data: await response.json() };
    },

    async register(name, email, password) {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password })
      });
      return { ok: response.ok, data: await response.json() };
    },

    async logout() {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      return { ok: response.ok, data: await response.json() };
    },

    async me() {
      const response = await fetch('/api/auth/me');
      return { ok: response.ok, data: await response.json() };
    }
  },

  // Places endpoints
  places: {
    async getAll(category = null, search = null) {
      const params = new URLSearchParams();
      if (category) params.append('category', category);
      if (search) params.append('search', search);

      const response = await fetch(`/api/places?${params}`);
      return await response.json();
    },

    async getById(id) {
      const response = await fetch(`/api/places/${id}`);
      return await response.json();
    },

    async create(placeData) {
      const response = await fetch('/api/user-places', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(placeData)
      });
      return { ok: response.ok, data: await response.json() };
    },

    async update(id, placeData) {
      const response = await fetch(`/api/user-places/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(placeData)
      });
      return { ok: response.ok, data: await response.json() };
    },

    async delete(id) {
      const response = await fetch(`/api/user-places/${id}`, {
        method: 'DELETE'
      });
      return { ok: response.ok, data: await response.json() };
    },

    async getMy() {
      const response = await fetch('/api/user-places/my');
      return await response.json();
    }
  },

  // Favorites endpoints
  favorites: {
    async getAll() {
      const response = await fetch('/api/favorites');
      return await response.json();
    },

    async add(placeId, placeType = 'system') {
      const response = await fetch('/api/favorites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ placeId, placeType })
      });
      return { ok: response.ok, data: await response.json() };
    },

    async remove(placeId, placeType = 'system') {
      const response = await fetch(`/api/favorites/${placeId}?placeType=${placeType}`, {
        method: 'DELETE'
      });
      return { ok: response.ok, data: await response.json() };
    }
  },

  // Routes endpoints
  routes: {
    async getAll() {
      const response = await fetch('/api/routes');
      return await response.json();
    },

    async getById(id) {
      const response = await fetch(`/api/routes/${id}`);
      return await response.json();
    }
  }
};
