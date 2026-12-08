import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database(path.join(__dirname, 'cultural-chelyabinsk.db'));

// Initialize database schema
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS user_places (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    short_title TEXT NOT NULL,
    address TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    category TEXT NOT NULL,
    description_today TEXT,
    description_history TEXT,
    is_public INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    place_id TEXT NOT NULL,
    place_type TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, place_id, place_type)
  );

  CREATE INDEX IF NOT EXISTS idx_user_places_user_id ON user_places(user_id);
  CREATE INDEX IF NOT EXISTS idx_user_places_public ON user_places(is_public);
  CREATE INDEX IF NOT EXISTS idx_favorites_user_id ON favorites(user_id);
`);

// Migration: role column for users (idempotent)
const userColumns = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
if (!userColumns.includes('role')) {
  db.exec('ALTER TABLE users ADD COLUMN role TEXT DEFAULT \'user\' CHECK (role IN (\'user\', \'moderator\', \'admin\'))');
}

// Migration: image columns for user places (idempotent)
const placeColumns = db.prepare('PRAGMA table_info(user_places)').all().map(c => c.name);
if (!placeColumns.includes('image_today')) {
  db.exec('ALTER TABLE user_places ADD COLUMN image_today TEXT');
}
if (!placeColumns.includes('image_history')) {
  db.exec('ALTER TABLE user_places ADD COLUMN image_history TEXT');
}

// User operations
export const userDb = {
  create: (email, password, name) => {
    const stmt = db.prepare('INSERT INTO users (email, password, name) VALUES (?, ?, ?)');
    return stmt.run(email, password, name);
  },

  findByEmail: (email) => {
    const stmt = db.prepare('SELECT * FROM users WHERE email = ?');
    return stmt.get(email);
  },

  findById: (id) => {
    const stmt = db.prepare('SELECT id, email, name, role, created_at FROM users WHERE id = ?');
    return stmt.get(id);
  },

  isModerator: (id) => {
    const stmt = db.prepare('SELECT role FROM users WHERE id = ?');
    const user = stmt.get(id);
    return user && (user.role === 'moderator' || user.role === 'admin');
  },

  isAdmin: (id) => {
    const stmt = db.prepare('SELECT role FROM users WHERE id = ?');
    const user = stmt.get(id);
    return user && user.role === 'admin';
  }
};

// User places operations
export const userPlacesDb = {
  create: (userId, placeData) => {
    const stmt = db.prepare(`
      INSERT INTO user_places
      (user_id, title, short_title, address, lat, lon, category, description_today, description_history, is_public, image_today, image_history)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    return stmt.run(
      userId,
      placeData.title,
      placeData.shortTitle,
      placeData.address,
      placeData.lat,
      placeData.lon,
      placeData.category,
      placeData.descriptionToday,
      placeData.descriptionHistory,
      placeData.isPublic ? 1 : 0,
      placeData.imageToday ?? null,
      placeData.imageHistory ?? null
    );
  },

  update: (id, userId, placeData) => {
    const stmt = db.prepare(`
      UPDATE user_places
      SET title = ?, short_title = ?, address = ?, lat = ?, lon = ?,
          category = ?, description_today = ?, description_history = ?,
          is_public = ?, image_today = COALESCE(?, image_today),
          image_history = COALESCE(?, image_history), updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ?
    `);
    return stmt.run(
      placeData.title,
      placeData.shortTitle,
      placeData.address,
      placeData.lat,
      placeData.lon,
      placeData.category,
      placeData.descriptionToday,
      placeData.descriptionHistory,
      placeData.isPublic ? 1 : 0,
      placeData.imageToday ?? null,
      placeData.imageHistory ?? null,
      id,
      userId
    );
  },

  delete: (id, userId) => {
    const stmt = db.prepare('DELETE FROM user_places WHERE id = ? AND user_id = ?');
    return stmt.run(id, userId);
  },

  findById: (id, userId = null) => {
    let stmt;
    if (userId) {
      stmt = db.prepare('SELECT * FROM user_places WHERE id = ? AND (user_id = ? OR is_public = 1)');
      return stmt.get(id, userId);
    } else {
      stmt = db.prepare('SELECT * FROM user_places WHERE id = ? AND is_public = 1');
      return stmt.get(id);
    }
  },

  findByUser: (userId) => {
    const stmt = db.prepare('SELECT * FROM user_places WHERE user_id = ? ORDER BY created_at DESC');
    return stmt.all(userId);
  },

  findPublic: () => {
    const stmt = db.prepare('SELECT * FROM user_places WHERE is_public = 1 ORDER BY created_at DESC');
    return stmt.all();
  },

  findAll: (userId = null) => {
    if (userId) {
      const stmt = db.prepare(`
        SELECT * FROM user_places
        WHERE user_id = ? OR is_public = 1
        ORDER BY created_at DESC
      `);
      return stmt.all(userId);
    } else {
      return userPlacesDb.findPublic();
    }
  }
};

// Favorites operations
export const favoritesDb = {
  add: (userId, placeId, placeType) => {
    const stmt = db.prepare('INSERT OR IGNORE INTO favorites (user_id, place_id, place_type) VALUES (?, ?, ?)');
    return stmt.run(userId, placeId, placeType);
  },

  remove: (userId, placeId, placeType) => {
    const stmt = db.prepare('DELETE FROM favorites WHERE user_id = ? AND place_id = ? AND place_type = ?');
    return stmt.run(userId, placeId, placeType);
  },

  findByUser: (userId) => {
    const stmt = db.prepare('SELECT place_id, place_type FROM favorites WHERE user_id = ?');
    return stmt.all(userId);
  },

  isFavorite: (userId, placeId, placeType) => {
    const stmt = db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND place_id = ? AND place_type = ? LIMIT 1');
    return stmt.get(userId, placeId, placeType) !== undefined;
  }
};

export default db;
