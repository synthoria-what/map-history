import crypto from 'crypto';
import os from 'os';
import bcrypt from 'bcryptjs';
import type { PrismaClient } from '@prisma/client';
import type { Env } from '../env.js';
import type { AdminPath } from './adminPath.js';

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function generateReadablePassword(): string {
  const bytes = crypto.randomBytes(12);
  let raw = '';
  for (let i = 0; i < 12; i += 1) {
    raw += PASSWORD_ALPHABET[bytes[i]! % PASSWORD_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

function detectLanIp(): string | null {
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        return info.address;
      }
    }
  }
  return null;
}

export interface BootstrapAdminResult {
  email: string;
  name: string;
  /** Plaintext password when newly created or rotated on startup; null when keeping existing prod password */
  password: string | null;
  status: 'created' | 'updated' | 'existing';
}

export async function ensureBootstrapAdmin(
  prisma: PrismaClient,
  env: Env,
): Promise<BootstrapAdminResult> {
  const email = env.ADMIN_EMAIL.toLowerCase();
  const name = env.ADMIN_NAME;

  const existingByEmail = await prisma.user.findUnique({ where: { email } });

  if (!existingByEmail) {
    const plainPassword = env.ADMIN_PASSWORD ?? generateReadablePassword();
    const passwordHash = await bcrypt.hash(plainPassword, 10);
    await prisma.user.create({
      data: {
        email,
        name,
        password: passwordHash,
        role: 'admin',
      },
    });
    return { email, name, password: plainPassword, status: 'created' };
  }

  const needsRoleFix = existingByEmail.role !== 'admin';

  if (env.ADMIN_PASSWORD) {
    const matches = await bcrypt.compare(env.ADMIN_PASSWORD, existingByEmail.password);
    if (!matches || needsRoleFix) {
      const passwordHash = matches ? existingByEmail.password : await bcrypt.hash(env.ADMIN_PASSWORD, 10);
      await prisma.user.update({
        where: { id: existingByEmail.id },
        data: { role: 'admin', password: passwordHash },
      });
      return {
        email,
        name: existingByEmail.name,
        password: env.ADMIN_PASSWORD,
        status: 'updated',
      };
    }
    return {
      email,
      name: existingByEmail.name,
      password: env.ADMIN_PASSWORD,
      status: 'existing',
    };
  }

  if (env.NODE_ENV === 'development' || env.ADMIN_RESET_PASSWORD) {
    const plainPassword = generateReadablePassword();
    const passwordHash = await bcrypt.hash(plainPassword, 10);
    await prisma.user.update({
      where: { id: existingByEmail.id },
      data: { role: 'admin', password: passwordHash },
    });
    return {
      email,
      name: existingByEmail.name,
      password: plainPassword,
      status: 'updated',
    };
  }

  if (needsRoleFix) {
    await prisma.user.update({
      where: { id: existingByEmail.id },
      data: { role: 'admin' },
    });
  }

  return {
    email,
    name: existingByEmail.name,
    password: null,
    status: 'existing',
  };
}

export function printAdminStartupBanner(opts: {
  env: Env;
  adminPath: AdminPath;
  adminAccount: BootstrapAdminResult;
}) {
  const { env, adminPath, adminAccount } = opts;
  const frontendBase = env.FRONTEND_URL.replace(/\/+$/, '');
  const lanIp = detectLanIp();

  let frontendPort = '5173';
  try {
    const parsed = new URL(frontendBase);
    frontendPort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
  } catch {
    // keep default
  }

  const lines: string[] = [
    '',
    '====================================================================',
    '  🔐 АДМИН-ПАНЕЛЬ И СЕРВИСЫ (РАЗДЕЛЬНЫЙ ЗАПУСК)',
    '====================================================================',
    `  Бэкенд API (local):  http://localhost:${env.PORT}`,
  ];

  if (lanIp) {
    lines.push(`  Бэкенд API (LAN):    http://${lanIp}:${env.PORT}`);
  }

  lines.push(`  Админка (local):     ${frontendBase}${adminPath.path}`);
  if (lanIp) {
    lines.push(`  Админка (LAN):       http://${lanIp}:${frontendPort}${adminPath.path}`);
  }
  lines.push(`  API-префикс админки: ${adminPath.apiPrefix}`);
  lines.push(
    adminPath.ephemeral
      ? '  Режим пути:          случайный на этот запуск (задайте ADMIN_PATH_SECRET для постоянного)'
      : '  Режим пути:          постоянный (из ADMIN_PATH_SECRET)',
  );
  lines.push('--------------------------------------------------------------------');
  lines.push(
    `  Профиль админа:      ${adminAccount.name} (${adminAccount.status === 'created' ? 'создан при запуске' : 'готов к входу'})`,
  );
  lines.push(`  Логин (Email):       ${adminAccount.email}`);
  lines.push(
    adminAccount.password
      ? `  Пароль:              ${adminAccount.password}`
      : '  Пароль:              (сохранён ранее; для сброса задайте ADMIN_RESET_PASSWORD=true)',
  );
  lines.push('====================================================================');
  lines.push('');

  console.log(lines.join('\n'));
}
