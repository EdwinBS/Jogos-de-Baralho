import { neon, type NeonQueryFunction } from '@neondatabase/serverless';
import type { GameState, RoundRankingEntry } from '@/games/presidente/types';

let _sql: NeonQueryFunction<false, false> | null = null;
let _schemaReady = false;

export function getSql(): NeonQueryFunction<false, false> {
  if (!_sql) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error(
        'DATABASE_URL não configurada. Conecte o banco Neon Postgres ao projeto na Vercel.'
      );
    }
    _sql = neon(url);
  }
  return _sql;
}

export async function ensureSchema(): Promise<void> {
  if (_schemaReady) return;
  const sql = getSql();
  await sql`
    CREATE TABLE IF NOT EXISTS rooms (
      code TEXT PRIMARY KEY,
      game_type TEXT NOT NULL DEFAULT 'presidente',
      status TEXT NOT NULL DEFAULT 'lobby',
      round_number INTEGER NOT NULL DEFAULT 0,
      host_player_id TEXT NOT NULL,
      state_json JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS round_history (
      id SERIAL PRIMARY KEY,
      room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
      round_number INTEGER NOT NULL,
      ranking_json JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  _schemaReady = true;
}

export async function createRoom(state: GameState): Promise<void> {
  await ensureSchema();
  const sql = getSql();
  const host = state.players.find((p) => p.isHost);
  await sql`
    INSERT INTO rooms (code, game_type, status, round_number, host_player_id, state_json)
    VALUES (
      ${state.roomCode},
      ${state.gameType},
      ${state.status},
      ${state.roundNumber},
      ${host?.id ?? ''},
      ${JSON.stringify(state)}::jsonb
    )
  `;
}

export async function cleanupInactiveRooms(): Promise<void> {
  await ensureSchema();
  const sql = getSql();
  await sql`
    DELETE FROM rooms WHERE updated_at < NOW() - INTERVAL '10 minutes'
  `;
}

export async function getRoomState(code: string): Promise<GameState | null> {
  await cleanupInactiveRooms();
  const sql = getSql();
  const rows = await sql`
    SELECT state_json FROM rooms WHERE code = ${code.toUpperCase()} LIMIT 1
  `;
  if (rows.length === 0) return null;
  const raw = rows[0].state_json;
  return (typeof raw === 'string' ? JSON.parse(raw) : raw) as GameState;
}

export async function saveRoomState(
  state: GameState,
  expectedUpdatedAt?: number
): Promise<boolean> {
  await ensureSchema();
  const sql = getSql();
  if (expectedUpdatedAt !== undefined) {
    const rows = await sql`
      UPDATE rooms
      SET
        status = ${state.status},
        round_number = ${state.roundNumber},
        state_json = ${JSON.stringify(state)}::jsonb,
        updated_at = NOW()
      WHERE code = ${state.roomCode}
        AND COALESCE((state_json->>'updatedAt')::bigint, 0) = ${expectedUpdatedAt}
      RETURNING code
    `;
    return rows.length > 0;
  }

  await sql`
    UPDATE rooms
    SET
      status = ${state.status},
      round_number = ${state.roundNumber},
      state_json = ${JSON.stringify(state)}::jsonb,
      updated_at = NOW()
    WHERE code = ${state.roomCode}
  `;
  return true;
}

export async function saveRoundHistory(
  roomCode: string,
  roundNumber: number,
  ranking: RoundRankingEntry[]
): Promise<void> {
  await ensureSchema();
  const sql = getSql();
  await sql`
    INSERT INTO round_history (room_code, round_number, ranking_json)
    VALUES (${roomCode}, ${roundNumber}, ${JSON.stringify(ranking)}::jsonb)
  `;
}

export async function closeRoom(code: string): Promise<void> {
  await ensureSchema();
  const sql = getSql();
  await sql`
    DELETE FROM rooms WHERE code = ${code.toUpperCase()}
  `;
}

export interface RoomSummary {
  code: string;
  gameType: string;
  status: string;
  roundNumber: number;
  playerCount: number;
  hostId: string;
  hostName: string;
  updatedAt: string;
}

export async function listRecentRooms(): Promise<RoomSummary[]> {
  await cleanupInactiveRooms();
  const sql = getSql();
  const rows = await sql`
    SELECT code, game_type, status, round_number, state_json, updated_at
    FROM rooms
    ORDER BY updated_at DESC
    LIMIT 12
  `;
  return rows.map((r) => {
    const state = (
      typeof r.state_json === 'string' ? JSON.parse(r.state_json) : r.state_json
    ) as GameState;
    const host = state.players.find((p) => p.isHost);
    return {
      code: r.code as string,
      gameType: r.game_type as string,
      status: r.status as string,
      roundNumber: r.round_number as number,
      playerCount: state.players.length,
      hostId: host?.id ?? '',
      hostName: host?.name ?? 'Anfitrião',
      updatedAt: String(r.updated_at),
    };
  });
}
