import { usePermissions } from 'react-admin';
import { useQuery } from 'react-query';
import { CalendarDays, MapPin, Route, Users } from 'lucide-react';
import { getAdminApiBase } from '../lib/adminConfig';
import { adminHttpClient } from './dataProvider';

export const sections = {
  users: { label: 'Пользователи', action: 'Добавить пользователя', icon: Users },
  places: { label: 'Метки', action: 'Добавить метку', icon: MapPin },
  afisha: { label: 'Афиша', action: 'Добавить событие', icon: CalendarDays },
  routes: { label: 'Маршруты', action: 'Создать маршрут', icon: Route },
};

export type Section = keyof typeof sections;
export const sectionKeys = Object.keys(sections) as Section[];

export interface SearchResult {
  resource: Section;
  id: string | number;
  title: string;
}

interface Overview {
  accounts?: { sessions: number; yesterday: number; userCount: number; newUsers: number };
  pending: number;
  eventCount: number;
  placeCount: number;
  routeCount: number;
  changes: (SearchResult & { createdAt: string; updatedAt: string })[];
}

export function useOverview(poll = false) {
  const { permissions } = usePermissions();
  return useQuery<Overview>(['overview', permissions], async () => {
    const { json } = await adminHttpClient(`${getAdminApiBase()}/overview`);
    return json;
  }, {
    enabled: permissions === 'admin' || permissions === 'moderator',
    refetchInterval: poll ? 60_000 : false,
    retry: 1,
  });
}

export function shortDate(value: string) {
  return new Date(value).toLocaleString('ru-RU', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}
