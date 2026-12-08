import express from 'express';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import db, { userDb, userPlacesDb, favoritesDb } from './database.js';
import { generateToken, authMiddleware, optionalAuth, moderatorMiddleware, adminMiddleware } from './auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Middleware
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static('public'));

// Mock data for system places (read-only)
const systemPlaces = [
  {
    id: 'theatre',
    type: 'system',
    category: 'theatre',
    title: 'Челябинский государственный Молодёжный театр',
    shortTitle: 'Молодёжный театр',
    address: 'ул. Кирова, 116',
    coords: [55.1644, 61.4026],
    images: {
      today: '/images/theatre-today.png',
      history: '/images/theatre-history.png'
    },
    today: {
      badge: '2027 · Афиша',
      desc: '17 июня в 19:00 — «Собачье сердце» по роману М. Булгакова. Театр для всей семьи, сочетающий классику и современный взгляд на искусство.',
      event: { title: 'Собачье сердце', date: '2027-06-17', time: '19:00' }
    },
    history: {
      badge: '1903–1980 · Архив',
      desc: 'Народный дом открылся в ноябре 1903 года. Здесь размещался самый крупный в городе театрально-концертный зал, библиотека-читальня и первый детский сад.',
      period: '1903–1980'
    }
  },
  {
    id: 'kirovka',
    type: 'system',
    category: 'family',
    title: 'Культурный кластер «Кировка»',
    shortTitle: 'Кластер «Кировка»',
    address: 'ул. Кирова, 94',
    coords: [55.1618, 61.4011],
    today: {
      badge: 'Выходной · Бесплатно',
      desc: '«Песочные истории» — крепость из кинетического песка и история города на ощупь. В День города здесь проходит акция «Челябинск читающий».'
    },
    history: {
      badge: '1930–1990 · Архив',
      desc: 'В прошлом — главная торговая магистраль Уфимская с купеческими домами, типографиями и первыми городскими фотоателье середины XX века.',
      period: '1930–1990'
    }
  },
  {
    id: 'miass',
    type: 'system',
    category: 'walk',
    title: 'Набережная реки Миасс',
    shortTitle: 'Набережная Миасса',
    address: 'ул. Труда, 153',
    coords: [55.1691, 61.4048],
    today: {
      badge: '13.09 · Праздник',
      desc: 'Вернисаж общественных организаций и творческих союзов города. Открытые лекции, уличные выставки и музыкальные вечера у воды.',
      event: { title: 'Вернисаж', date: '2027-09-13' }
    },
    history: {
      badge: '1940–1985 · Архив',
      desc: 'Рядом с Хлебной площадью располагались деревянные пристани, торговые ряды и первые каменные мосты, связывавшие центр с Заречьем.',
      period: '1940–1985'
    }
  },
  {
    id: 'library',
    type: 'system',
    category: 'family',
    title: 'Детская библиотека №17',
    shortTitle: 'Библиотека №17',
    address: 'ул. Свободы, 88',
    coords: [55.1629, 61.4112],
    today: {
      badge: 'Будний вечер · 0+',
      desc: '«Мамины сказки» (0+), мастер-класс по росписи фигурок и настольная «Озорная игротека» — игры серии «Удивительный Челябинск».'
    },
    history: {
      badge: '1950–1990 · Архив',
      desc: 'Открыта в послевоенные годы как районный читальный зал и кружок юных краеведов, где школьники собирали первые фотоальбомы города.',
      period: '1950–1990'
    }
  }
];

// Routes for system places
const routes = [
  {
    id: 'family',
    title: 'Молодая семья с ребёнком',
    audience: 'Семья с детьми',
    duration: '3–4 ч',
    budget: 'Бесплатно / до 500 ₽',
    stops: [
      { num: 1, title: 'Кластер «Кировка» · «Песочные истории»', desc: 'Крепость из кинетического песка, история города на ощупь', placeId: 'kirovka' },
      { num: 2, title: '«Озорная игротека»', desc: 'Настольные игры «Удивительный Челябинск»', placeId: 'kirovka' },
      { num: 3, title: 'Детская библиотека №17 (0+)', desc: 'Мастер-класс по росписи фигурок и «Мамины сказки»', placeId: 'library' }
    ]
  }
];

// Helper to format user place for API
function formatUserPlace(place) {
  return {
    id: `user-${place.id}`,
    type: 'user',
    category: place.category,
    title: place.title,
    shortTitle: place.short_title,
    address: place.address,
    coords: [place.lat, place.lon],
    today: {
      badge: '2027',
      desc: place.description_today || ''
    },
    history: {
      badge: 'История',
      desc: place.description_history || ''
    },
    isPublic: place.is_public === 1,
    images: {
      today: place.image_today || null,
      history: place.image_history || null
    },
    userId: place.user_id,
    createdAt: place.created_at
  };
}

// Auth Routes
app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, password, name } = req.body;

    if (!email || !password || !name) {
      return res.status(400).json({ error: 'Все поля обязательны' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Пароль должен быть не менее 6 символов' });
    }

    const existingUser = userDb.findByEmail(email);
    if (existingUser) {
      return res.status(400).json({ error: 'Пользователь с таким email уже существует' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const result = userDb.create(email, hashedPassword, name);

    const token = generateToken(result.lastInsertRowid);
    res.cookie('auth_token', token, {
      httpOnly: true,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      sameSite: 'strict'
    });

    res.json({
      success: true,
      user: { id: result.lastInsertRowid, email, name }
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Ошибка регистрации' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email и пароль обязательны' });
    }

    const user = userDb.findByEmail(email);
    if (!user) {
      return res.status(401).json({ error: 'Неверный email или пароль' });
    }

    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Неверный email или пароль' });
    }

    const token = generateToken(user.id);
    res.cookie('auth_token', token, {
      httpOnly: true,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      sameSite: 'strict'
    });

    res.json({
      success: true,
      user: { id: user.id, email: user.email, name: user.name }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Ошибка входа' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('auth_token');
  res.json({ success: true });
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  const user = userDb.findById(req.userId);
  if (!user) {
    return res.status(404).json({ error: 'Пользователь не найден' });
  }
  res.json({ user });
});

// Places API (system + user places)
app.get('/api/places', optionalAuth, (req, res) => {
  const { category, search } = req.query;

  let places = [...systemPlaces];

  // Add user places
  const userPlaces = userPlacesDb.findAll(req.userId);
  places = places.concat(userPlaces.map(formatUserPlace));

  // Filter by category
  if (category && category !== 'all') {
    places = places.filter(p => p.category === category);
  }

  // Search
  if (search) {
    const q = search.toLowerCase();
    places = places.filter(p =>
      p.title.toLowerCase().includes(q) ||
      p.address.toLowerCase().includes(q)
    );
  }

  res.json(places);
});

app.get('/api/places/:id', optionalAuth, (req, res) => {
  const { id } = req.params;

  // Check system places
  const systemPlace = systemPlaces.find(p => p.id === id);
  if (systemPlace) {
    return res.json(systemPlace);
  }

  // Check user places
  if (id.startsWith('user-')) {
    const dbId = parseInt(id.replace('user-', ''));
    const userPlace = userPlacesDb.findById(dbId, req.userId);

    if (userPlace) {
      return res.json(formatUserPlace(userPlace));
    }
  }

  res.status(404).json({ error: 'Место не найдено' });
});

// User Places API (protected)
app.post('/api/user-places', authMiddleware, (req, res) => {
  try {
    const { title, shortTitle, address, lat, lon, category, descriptionToday, descriptionHistory, isPublic } = req.body;

    if (!title || !shortTitle || !address || !lat || !lon || !category) {
      return res.status(400).json({ error: 'Обязательные поля: title, shortTitle, address, lat, lon, category' });
    }

    const result = userPlacesDb.create(req.userId, {
      title,
      shortTitle,
      address,
      lat,
      lon,
      category,
      descriptionToday: descriptionToday || '',
      descriptionHistory: descriptionHistory || '',
      isPublic: isPublic || false,
      imageToday: req.body.imageToday || null,
      imageHistory: req.body.imageHistory || null
    });

    const place = userPlacesDb.findById(result.lastInsertRowid, req.userId);
    res.json({ success: true, place: formatUserPlace(place) });
  } catch (error) {
    console.error('Create place error:', error);
    res.status(500).json({ error: 'Ошибка создания метки' });
  }
});

app.put('/api/user-places/:id', authMiddleware, (req, res) => {
  try {
    const dbId = parseInt(req.params.id.replace('user-', ''));
    const { title, shortTitle, address, lat, lon, category, descriptionToday, descriptionHistory, isPublic } = req.body;

    if (!title || !shortTitle || !address || !lat || !lon || !category) {
      return res.status(400).json({ error: 'Обязательные поля: title, shortTitle, address, lat, lon, category' });
    }

    const result = userPlacesDb.update(dbId, req.userId, {
      title,
      shortTitle,
      address,
      lat,
      lon,
      category,
      descriptionToday: descriptionToday || '',
      descriptionHistory: descriptionHistory || '',
      isPublic: isPublic || false,
      imageToday: req.body.imageToday || null,
      imageHistory: req.body.imageHistory || null
    });

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Метка не найдена или нет прав на редактирование' });
    }

    const place = userPlacesDb.findById(dbId, req.userId);
    res.json({ success: true, place: formatUserPlace(place) });
  } catch (error) {
    console.error('Update place error:', error);
    res.status(500).json({ error: 'Ошибка обновления метки' });
  }
});

app.delete('/api/user-places/:id', authMiddleware, (req, res) => {
  try {
    const dbId = parseInt(req.params.id.replace('user-', ''));
    const result = userPlacesDb.delete(dbId, req.userId);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Метка не найдена или нет прав на удаление' });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Delete place error:', error);
    res.status(500).json({ error: 'Ошибка удаления метки' });
  }
});

app.get('/api/user-places/my', authMiddleware, (req, res) => {
  const places = userPlacesDb.findByUser(req.userId);
  res.json(places.map(formatUserPlace));
});

// Moderator/Admin API for managing all user places
app.get('/api/moderator/places', moderatorMiddleware, (req, res) => {
  const places = userPlacesDb.findAll(); // All places including private
  res.json(places.map(formatUserPlace));
});

app.put('/api/moderator/places/:id', moderatorMiddleware, (req, res) => {
  try {
    const dbId = parseInt(req.params.id.replace('user-', ''));
    const { title, shortTitle, address, lat, lon, category, descriptionToday, descriptionHistory, isPublic } = req.body;

    if (!title || !shortTitle || !address || !lat || !lon || !category) {
      return res.status(400).json({ error: 'Обязательные поля: title, shortTitle, address, lat, lon, category' });
    }

    // Moderator can edit any place - get the actual user_id from the place
    const place = userPlacesDb.findById(dbId);
    if (!place) {
      return res.status(404).json({ error: 'Метка не найдена' });
    }

    const result = userPlacesDb.update(dbId, place.user_id, {
      title,
      shortTitle,
      address,
      lat,
      lon,
      category,
      descriptionToday: descriptionToday || '',
      descriptionHistory: descriptionHistory || '',
      isPublic: isPublic || false,
      imageToday: req.body.imageToday || null,
      imageHistory: req.body.imageHistory || null
    });

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Метка не найдена' });
    }

    const updatedPlace = userPlacesDb.findById(dbId);
    res.json({ success: true, place: formatUserPlace(updatedPlace) });
  } catch (error) {
    console.error('Moderator update place error:', error);
    res.status(500).json({ error: 'Ошибка обновления метки' });
  }
});

app.delete('/api/moderator/places/:id', moderatorMiddleware, (req, res) => {
  try {
    const dbId = parseInt(req.params.id.replace('user-', ''));

    const place = userPlacesDb.findById(dbId);
    if (!place) {
      return res.status(404).json({ error: 'Метка не найдена' });
    }

    const result = userPlacesDb.delete(dbId, place.user_id);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Метка не найдена' });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Moderator delete place error:', error);
    res.status(500).json({ error: 'Ошибка удаления метки' });
  }
});

// Admin API for user management
app.get('/api/admin/users', adminMiddleware, (req, res) => {
  const stmt = db.prepare('SELECT id, email, name, role, created_at FROM users ORDER BY created_at DESC');
  const users = stmt.all();
  res.json(users);
});

app.put('/api/admin/users/:id/role', adminMiddleware, (req, res) => {
  const { role } = req.body;
  if (!['user', 'moderator', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Недопустимая роль' });
  }

  const stmt = db.prepare('UPDATE users SET role = ? WHERE id = ?');
  const result = stmt.run(role, req.params.id);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Пользователь не найден' });
  }

  res.json({ success: true });
});

// Favorites API
app.post('/api/favorites', authMiddleware, (req, res) => {
  try {
    const { placeId, placeType } = req.body;
    favoritesDb.add(req.userId, placeId, placeType || 'system');
    res.json({ success: true });
  } catch (error) {
    console.error('Add favorite error:', error);
    res.status(500).json({ error: 'Ошибка добавления в избранное' });
  }
});

app.delete('/api/favorites/:placeId', authMiddleware, (req, res) => {
  try {
    const { placeId } = req.params;
    const { placeType } = req.query;
    favoritesDb.remove(req.userId, placeId, placeType || 'system');
    res.json({ success: true });
  } catch (error) {
    console.error('Remove favorite error:', error);
    res.status(500).json({ error: 'Ошибка удаления из избранного' });
  }
});

app.get('/api/favorites', authMiddleware, (req, res) => {
  const favorites = favoritesDb.findByUser(req.userId);
  res.json(favorites);
});

// Routes API
app.get('/api/routes', (req, res) => {
  res.json(routes);
});

app.get('/api/routes/:id', (req, res) => {
  const route = routes.find(r => r.id === req.params.id);
  if (!route) {
    return res.status(404).json({ error: 'Route not found' });
  }
  res.json(route);
});

// Submit API
app.post('/api/submit', (req, res) => {
  const { title, address, description } = req.body;
  console.log('New submission:', { title, address, description });
  res.json({ success: true, message: 'Заявка отправлена в редакцию' });
});

// Image upload: base64 data URL -> public/uploads/<random>.<ext>
app.post('/api/upload', authMiddleware, (req, res) => {
  const match = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(req.body?.data || '');
  if (!match) {
    return res.status(400).json({ error: 'Нужен файл изображения (png, jpg, webp или gif)' });
  }

  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const name = `${crypto.randomUUID()}.${ext}`;
  const dir = path.join(__dirname, 'public', 'uploads');

  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), Buffer.from(match[2], 'base64'));

  res.json({ success: true, url: `/uploads/${name}` });
});

// Serve main page
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`🏛️  Cultural Chelyabinsk server running at http://localhost:${PORT}`);
  console.log(`📍 Map interface: http://localhost:${PORT}`);
  console.log(`🔐 Authentication enabled with SQLite database`);
});
