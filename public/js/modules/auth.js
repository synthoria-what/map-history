// Authentication module
import { api } from './api.js';
import { showToast } from './ui.js';

export class AuthManager {
  constructor(state) {
    this.state = state;
    this.setupEventListeners();
  }

  setupEventListeners() {
    document.getElementById('btnLogin')?.addEventListener('click', () => this.openModal('login'));
    document.getElementById('btnRegister')?.addEventListener('click', () => this.openModal('register'));
    document.getElementById('btnLogout')?.addEventListener('click', () => this.logout());
    document.getElementById('userAvatarBtn')?.addEventListener('click', () => this.toggleUserMenu());

    document.getElementById('loginForm')?.addEventListener('submit', (e) => this.handleLogin(e));
    document.getElementById('registerForm')?.addEventListener('submit', (e) => this.handleRegister(e));

    // Close dropdown when clicking outside
    document.addEventListener('click', (e) => {
      const userMenu = document.getElementById('userMenu');
      const dropdown = document.getElementById('userDropdownMenu');
      if (userMenu && !userMenu.contains(e.target) && dropdown) {
        dropdown.classList.remove('open');
      }
    });
  }

  async checkAuth() {
    const result = await api.auth.me();
    if (result.ok) {
      this.state.user = result.data.user;
    } else {
      this.state.user = null;
    }
    this.updateUI();
  }

  updateUI() {
    const authButtons = document.getElementById('authButtons');
    const userMenu = document.getElementById('userMenu');
    const userName = document.getElementById('userName');

    if (this.state.user) {
      authButtons.style.display = 'none';
      userMenu.style.display = 'flex';
      userName.textContent = this.state.user.name;
    } else {
      authButtons.style.display = 'flex';
      userMenu.style.display = 'none';
    }
  }

  openModal(type) {
    const modalId = type === 'login' ? 'loginModal' : 'registerModal';
    document.getElementById(modalId).classList.add('open');
  }

  closeModal(type) {
    const modalId = type === 'login' ? 'loginModal' : 'registerModal';
    document.getElementById(modalId).classList.remove('open');

    if (type === 'login') {
      document.getElementById('loginForm').reset();
      document.getElementById('loginError').textContent = '';
    } else {
      document.getElementById('registerForm').reset();
      document.getElementById('registerError').textContent = '';
    }
  }

  switchToRegister() {
    this.closeModal('login');
    this.openModal('register');
  }

  switchToLogin() {
    this.closeModal('register');
    this.openModal('login');
  }

  async handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    const errorEl = document.getElementById('loginError');

    const result = await api.auth.login(email, password);

    if (result.ok) {
      this.state.user = result.data.user;
      this.updateUI();
      this.closeModal('login');
      showToast('Вы успешно вошли в систему');

      // Reload places to show user's places
      if (window.placesManager) {
        window.placesManager.loadPlaces();
      }
    } else {
      errorEl.textContent = result.data.error || 'Ошибка входа';
    }
  }

  async handleRegister(e) {
    e.preventDefault();
    const name = document.getElementById('registerName').value;
    const email = document.getElementById('registerEmail').value;
    const password = document.getElementById('registerPassword').value;
    const errorEl = document.getElementById('registerError');

    const result = await api.auth.register(name, email, password);

    if (result.ok) {
      this.state.user = result.data.user;
      this.updateUI();
      this.closeModal('register');
      showToast('Регистрация успешна! Добро пожаловать!');

      if (window.placesManager) {
        window.placesManager.loadPlaces();
      }
    } else {
      errorEl.textContent = result.data.error || 'Ошибка регистрации';
    }
  }

  async logout() {
    await api.auth.logout();
    this.state.user = null;
    this.updateUI();
    showToast('Вы вышли из системы');

    if (window.placesManager) {
      window.placesManager.loadPlaces();
    }

    if (this.state.currentPage === 'my-places') {
      window.navigateTo('map');
    }
  }

  toggleUserMenu() {
    const menu = document.getElementById('userDropdownMenu');
    menu.classList.toggle('open');
  }
}

// Global functions for inline onclick handlers
window.closeAuthModal = function(modalId) {
  document.getElementById(modalId).classList.remove('open');
  if (modalId === 'loginModal') {
    document.getElementById('loginForm').reset();
    document.getElementById('loginError').textContent = '';
  } else if (modalId === 'registerModal') {
    document.getElementById('registerForm').reset();
    document.getElementById('registerError').textContent = '';
  }
};

window.switchToRegister = function() {
  if (window.authManager) {
    window.authManager.switchToRegister();
  }
};

window.switchToLogin = function() {
  if (window.authManager) {
    window.authManager.switchToLogin();
  }
};
