'use client';

const ID_KEY = 'clube_baralho_player_id';
const NAME_KEY = 'clube_baralho_player_name';
const SECRET_KEY = 'clube_baralho_player_secret';

export function getOrCreatePlayerId(): string {
  if (typeof window === 'undefined') return '';
  let id = window.localStorage.getItem(ID_KEY);
  if (!id) {
    id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(ID_KEY, id);
  }
  return id;
}

export function getOrCreatePlayerSecret(): string {
  if (typeof window === 'undefined') return '';
  let secret = window.localStorage.getItem(SECRET_KEY);
  if (!secret) {
    secret =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
    window.localStorage.setItem(SECRET_KEY, secret);
  }
  return secret;
}

export function getSavedPlayerName(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(NAME_KEY) ?? '';
}

export function savePlayerName(name: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(NAME_KEY, name.trim());
}
