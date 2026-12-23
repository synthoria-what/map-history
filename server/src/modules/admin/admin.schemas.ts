import { z } from 'zod';
import { registerSchema } from '../auth/auth.schemas.js';

export const ROLE_VALUES = ['user', 'moderator', 'admin'] as const;

export const updateUserSchema = z.object({
  name: z.string().min(1, 'Имя обязательно'),
  email: z.string().email('Некорректный email'),
  role: z.enum(ROLE_VALUES, { errorMap: () => ({ message: 'Недопустимая роль' }) }),
});

export const createUserSchema = updateUserSchema.extend({
  name: updateUserSchema.shape.name.trim().min(1, 'Имя обязательно'),
  email: z.string().trim().email('Некорректный email'),
  password: registerSchema.shape.password.refine(
    (value) => Buffer.byteLength(value, 'utf8') <= 72,
    'Пароль должен занимать не более 72 байт',
  ),
});

export const roleSchema = z.object({
  role: z.enum(ROLE_VALUES, { errorMap: () => ({ message: 'Недопустимая роль' }) }),
});

export const listUsersSchema = z.object({
  search: z.string().optional().default(''),
  role: z.enum(ROLE_VALUES).optional(),
  page: z.coerce.number().int().positive().default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(25),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type RoleInput = z.infer<typeof roleSchema>;
export type ListUsersInput = z.infer<typeof listUsersSchema>;
