import { z } from 'zod';

export const createPlaceSchema = z.object({
  title: z.string().min(1, 'Название обязательно'),
  shortTitle: z.string().min(1, 'Короткое название обязательно'),
  address: z.string().min(1, 'Адрес обязателен'),
  lat: z.number().refine((n) => n >= -90 && n <= 90, 'Некорректная широта'),
  lon: z.number().refine((n) => n >= -180 && n <= 180, 'Некорректная долгота'),
  category: z.string().min(1, 'Категория обязательна'),
  descriptionToday: z.string().optional().default(''),
  descriptionHistory: z.string().optional().default(''),
  imageToday: z.string().nullable().optional(),
  imageHistory: z.string().nullable().optional(),
});

export const updatePlaceSchema = createPlaceSchema;

export const moderatorUpdatePlaceSchema = updatePlaceSchema.extend({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  rejectReason: z.string().max(1000).nullable().optional(),
});

export const listPlacesSchema = z.object({
  search: z.string().optional().default(''),
  category: z.string().optional(),
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  page: z.coerce.number().int().positive().default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.string().optional().default('createdAt:DESC'),
});

export type CreatePlaceInput = z.infer<typeof createPlaceSchema>;
export type UpdatePlaceInput = z.infer<typeof updatePlaceSchema>;
export type ModeratorUpdatePlaceInput = z.infer<typeof moderatorUpdatePlaceSchema>;
export type ListPlacesInput = z.infer<typeof listPlacesSchema>;
