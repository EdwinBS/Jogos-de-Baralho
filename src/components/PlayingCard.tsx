'use client';

import type { Card, Role } from '@/games/presidente/types';

interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  selected?: boolean;
  disabled?: boolean;
  receivedFromRole?: Role;
  receivedFromName?: string;
  animateIn?: 'from-hand' | 'from-opponent';
  flyingOut?: boolean;
  onClick?: () => void;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlayingCardProps['size']>, string> = {
  xs: 'w-8 h-11 rounded',
  sm: 'w-14 h-20 rounded-md',
  md: 'w-20 h-28 rounded-lg',
  lg: 'w-24 h-34 sm:w-28 sm:h-40 rounded-xl',
};

const RECEIVED_RING_BY_ROLE: Record<Role, string> = {
  presidente: 'ring-4 ring-purple-400 shadow-purple-400/40',
  vice_presidente: 'ring-4 ring-rose-500 shadow-rose-500/40',
  neutro: 'ring-4 ring-slate-300 shadow-slate-300/30',
  vice_contribuidor: 'ring-4 ring-orange-400 shadow-orange-400/40',
  contribuidor: 'ring-4 ring-sky-400 shadow-sky-400/40',
  sem_cargo: 'ring-4 ring-emerald-400 shadow-emerald-400/30',
};

const RECEIVED_TAG_BY_ROLE: Record<Role, string> = {
  presidente: 'bg-purple-500 text-white',
  vice_presidente: 'bg-rose-500 text-white',
  neutro: 'bg-slate-300 text-slate-950',
  vice_contribuidor: 'bg-orange-400 text-slate-950',
  contribuidor: 'bg-sky-400 text-slate-950',
  sem_cargo: 'bg-emerald-400 text-slate-950',
};

export function PlayingCard({
  card,
  faceDown = false,
  size = 'md',
  selected = false,
  disabled = false,
  receivedFromRole,
  receivedFromName,
  animateIn,
  flyingOut = false,
  onClick,
  className = '',
}: PlayingCardProps) {
  const src = faceDown || !card ? '/cards/backs/red.svg' : card.imagePath;
  const alt = faceDown || !card ? 'Carta virada' : `${card.rank} de ${card.suit}`;

  const interactive = Boolean(onClick) && !disabled;
  const receivedRing = receivedFromRole
    ? RECEIVED_RING_BY_ROLE[receivedFromRole]
    : '';

  return (
    <button
      type="button"
      disabled={!interactive}
      onClick={onClick}
      className={[
        'relative inline-block select-none overflow-hidden bg-white transition-all duration-200 card-shadow',
        SIZE_CLASSES[size],
        flyingOut
          ? '-translate-y-24 scale-90 opacity-0'
          : selected
            ? '-translate-y-4 ring-4 ring-amber-300 shadow-amber-400/40'
            : receivedRing
              ? `${receivedRing} ${interactive ? 'hover:-translate-y-2 cursor-pointer' : ''}`
              : interactive
                ? 'hover:-translate-y-2 hover:ring-2 hover:ring-emerald-300 cursor-pointer'
                : 'cursor-default',
        animateIn === 'from-hand'
          ? 'animate-card-from-hand'
          : animateIn === 'from-opponent'
            ? 'animate-card-from-opponent'
            : '',
        disabled ? 'opacity-55' : '',
        className,
      ].join(' ')}
      title={receivedFromName ? `${alt} (Recebida de ${receivedFromName})` : alt}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        draggable={false}
        className="h-full w-full object-contain pointer-events-none"
      />
      {receivedFromRole && receivedFromName && size !== 'xs' && (
        <span
          className={`absolute bottom-0 inset-x-0 truncate px-1 py-0.5 text-[9px] font-bold text-center leading-tight ${RECEIVED_TAG_BY_ROLE[receivedFromRole]}`}
        >
          {receivedFromName}
        </span>
      )}
    </button>
  );
}
