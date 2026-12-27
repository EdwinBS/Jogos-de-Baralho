'use client';

import type { Role } from '@/games/presidente/types';

const ROLE_STYLES: Record<Role, { label: string; classes: string }> = {
  presidente: {
    label: 'Presidente',
    classes: 'bg-purple-600 text-white',
  },
  vice_presidente: {
    label: 'Vice-Presidente',
    classes: 'bg-rose-600 text-white',
  },
  neutro: {
    label: 'Neutro',
    classes: 'bg-slate-600 text-white',
  },
  vice_contribuidor: {
    label: 'Vice-Contribuidor',
    classes: 'bg-orange-600 text-white',
  },
  contribuidor: {
    label: 'Contribuidor',
    classes: 'bg-sky-600 text-white',
  },
  sem_cargo: {
    label: 'Sem Cargo',
    classes: 'bg-slate-700 text-white',
  },
};

export function RoleBadge({ role }: { role: Role }) {
  const cfg = ROLE_STYLES[role] ?? ROLE_STYLES.sem_cargo;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${cfg.classes}`}
    >
      {cfg.label}
    </span>
  );
}
