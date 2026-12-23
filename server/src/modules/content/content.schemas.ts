import { z } from 'zod';

const statusEnum = z.enum(['draft', 'published']).default('published');

const optionalNullableTrimmed = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => {
      if (v === undefined) return undefined;
      if (v === null) return null;
      const trimmed = v.trim();
      return trimmed.length > 0 ? trimmed : null;
    });

const isoDateString = z
  .string()
  .min(1, 'Дата и время обязательны')
  .refine((v) => !Number.isNaN(new Date(v).getTime()), 'Некорректный формат даты и времени');

export const afishaCreateSchema = z.object({
  title: z.string().trim().min(1, 'Название обязательно').max(300),
  description: z.string().max(5000).default(''),
  venue: z.string().max(300).default(''),
  placeId: optionalNullableTrimmed(100),
  category: z.string().max(50).default('other'),
  price: z.string().max(100).default(''),
  image: optionalNullableTrimmed(2000),
  startsAt: isoDateString,
  status: statusEnum,
});

export const afishaUpdateSchema = afishaCreateSchema.partial();

export const routeStopSchema = z.object({
  num: z.number().int().positive().optional(),
  title: z.string().trim().min(1, 'Название остановки обязательно').max(300),
  desc: z.string().max(2000).default(''),
  placeId: optionalNullableTrimmed(100),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lon: z.number().min(-180).max(180).nullable().optional(),
});

export const routeCreateSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1, 'Slug обязателен')
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug: только латиница, цифры и дефисы')
    .optional(),
  title: z.string().trim().min(1, 'Название обязательно').max(300),
  audience: z.string().max(200).default(''),
  description: z.string().max(5000).default(''),
  duration: z.string().max(50).default(''),
  budget: z.string().max(100).default(''),
  status: statusEnum,
  stops: z.array(routeStopSchema).min(1, 'Добавьте хотя бы одну остановку').max(50),
});

export const routeUpdateSchema = routeCreateSchema.partial();

export type AfishaCreateInput = z.infer<typeof afishaCreateSchema>;
export type AfishaUpdateInput = z.infer<typeof afishaUpdateSchema>;
export type RouteCreateInput = z.infer<typeof routeCreateSchema>;
export type RouteUpdateInput = z.infer<typeof routeUpdateSchema>;
