export type Suit = 'clubs' | 'diamonds' | 'hearts' | 'spades';

export type RankLabel =
  | 'A'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K';

export interface Card {
  id: string;
  suit: Suit;
  rank: RankLabel;
  /** 1 (A) through 13 (K). Higher wins. */
  value: number;
  imagePath: string;
}

export type Role =
  | 'sem_cargo'
  | 'presidente'
  | 'vice_presidente'
  | 'neutro'
  | 'vice_contribuidor'
  | 'contribuidor';

export interface Player {
  id: string;
  secret?: string;
  name: string;
  isBot: boolean;
  isHost: boolean;
  role: Role;
  hand: Card[];
  score: number;
  seatIndex: number;
}

export interface TablePlay {
  playerId: string;
  playerName: string;
  cards: Card[];
  rankValue: number;
  count: number;
}

export interface ExchangeTask {
  fromPlayerId: string;
  fromRole: Role;
  toPlayerId: string;
  toRole: Role;
  count: number;
  completed: boolean;
  mandatory?: boolean;
  lockedCardIds?: string[];
  givenCards?: Card[];
}

export interface ExchangeRecord {
  fromName: string;
  fromRole: Role;
  toName: string;
  toRole: Role;
  cards: Card[];
  automatic: boolean;
}

export interface ReceivedCardInfo {
  fromName: string;
  fromRole: Role;
}

export interface RoundRankingEntry {
  playerId: string;
  name: string;
  finishPosition: number;
  newRole: Role;
  pointsEarned: number;
}

export type GameStatus = 'lobby' | 'exchange' | 'playing' | 'round_end';

export interface GameState {
  roomCode: string;
  gameType: 'presidente';
  status: GameStatus;
  roundNumber: number;
  players: Player[];
  /** Ordered list of playerIds defining turn order for this round. */
  turnOrder: string[];
  currentTurnIndex: number;
  tablePlay: TablePlay | null;
  tableClearAt?: number | null;
  /** Player IDs who have passed during the current trick. */
  passedPlayerIds: string[];
  /** Player IDs in the order they emptied their hands this round. */
  finishOrder: string[];
  /** Pending manual return donations (Presidente -> Contribuidor, Vice-Presidente -> Vice-Contribuidor). */
  exchangeTasks: ExchangeTask[];
  /** Log of automatic + manual exchanges in the current round for display. */
  exchangeRecords: ExchangeRecord[];
  /** Final ranking of the most recently completed round. */
  lastRoundRanking: RoundRankingEntry[];
  receivedCards?: Record<string, Record<string, ReceivedCardInfo>>;
  turnTimeLimitSeconds?: number | null;
  turnStartedAt?: number | null;
  exchangeStartedAt?: number | null;
  leftoverCardCount?: number;
  actionLog: string[];
  updatedAt: number;
}

export interface PublicPlayer {
  id: string;
  name: string;
  isBot: boolean;
  isHost: boolean;
  role: Role;
  handCount: number;
  score: number;
  seatIndex: number;
  hasPassed: boolean;
  finishPosition: number | null;
}

export interface PublicGameState {
  roomCode: string;
  gameType: 'presidente';
  status: GameStatus;
  roundNumber: number;
  players: PublicPlayer[];
  turnOrder: string[];
  currentTurnPlayerId: string | null;
  tablePlay: TablePlay | null;
  tableClearAt: number | null;
  finishOrder: string[];
  myHand: Card[];
  myPendingExchange: ExchangeTask | null;
  myReceivedCards: Record<string, ReceivedCardInfo>;
  turnTimeLimitSeconds: number | null;
  turnStartedAt: number | null;
  exchangeStartedAt: number | null;
  exchangeTasks: ExchangeTask[];
  exchangeRecords: ExchangeRecord[];
  receivedCards?: Record<string, Record<string, ReceivedCardInfo>>;
  lastRoundRanking: RoundRankingEntry[];
  leftoverCardCount: number;
  actionLog: string[];
  updatedAt: number;
}
