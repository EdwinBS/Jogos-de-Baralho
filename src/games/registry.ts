export interface GameCatalogItem {
  id: string;
  name: string;
  subtitle: string;
  minPlayers: number;
  maxPlayers: number;
  status: 'available' | 'coming_soon';
  description: string;
  badge: string;
}

export const GAME_CATALOG: GameCatalogItem[] = [
  {
    id: 'presidente',
    name: 'Presidente',
    subtitle: 'Hierarquia, troca de cartas e estratégia',
    minPlayers: 4,
    maxPlayers: 8,
    status: 'available',
    badge: 'Disponível',
    description:
      'Baralho de 52 cartas (A até K). Vença para se tornar Presidente, receba as melhores cartas do Contribuidor e defenda seu cargo nas próximas rodadas.',
  },
];
