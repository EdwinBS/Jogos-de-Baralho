import { NextResponse } from 'next/server';
import {
  addBotPlayer,
  addHumanPlayer,
  advanceOneBotStep,
  applyExchangeChoice,
  applyPassTurn,
  applyPlayCards,
  applyTimeoutTurn,
  assertPlayerSecret,
  removeBotPlayer,
  setTurnTimeLimit,
  startRound,
  toPublicState,
} from '@/games/presidente/engine';
import { closeRoom, getRoomState, saveRoomState, saveRoundHistory } from '@/lib/db';

type ActionPayload = (
  | { action: 'join'; playerId: string; playerName: string }
  | { action: 'add_bot'; playerId: string }
  | { action: 'remove_bot'; playerId: string; botId?: string }
  | { action: 'start_round'; playerId: string }
  | { action: 'exchange'; playerId: string; cardIds: string[] }
  | { action: 'play'; playerId: string; cardIds: string[] }
  | { action: 'pass'; playerId: string }
  | { action: 'bot_step'; playerId: string }
  | { action: 'set_turn_time'; playerId: string; turnTimeLimitSeconds: number | null }
  | { action: 'timeout_turn'; playerId: string }
  | { action: 'close_room'; playerId: string }
) & { playerSecret?: string };

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = (await request.json()) as ActionPayload;
    const roomCode = code.toUpperCase();
    const playerSecret =
      body.playerSecret ?? request.headers.get('x-player-secret') ?? undefined;

    for (let attempt = 0; attempt < 3; attempt++) {
      const state = await getRoomState(roomCode);
      if (!state) {
        return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 });
      }

      const previousStatus = state.status;
      const previousUpdatedAt = state.updatedAt;

      if (body.action !== 'join') {
        assertPlayerSecret(state, body.playerId, playerSecret);
      }

      switch (body.action) {
        case 'join':
          addHumanPlayer(state, body.playerId, body.playerName, playerSecret);
          break;
        case 'add_bot':
          addBotPlayer(state, body.playerId);
          break;
        case 'remove_bot':
          removeBotPlayer(state, body.playerId, body.botId);
          break;
        case 'start_round':
          startRound(state, body.playerId);
          break;
        case 'exchange':
          applyExchangeChoice(state, body.playerId, body.cardIds);
          break;
        case 'play':
          applyPlayCards(state, body.playerId, body.cardIds);
          break;
        case 'pass':
          applyPassTurn(state, body.playerId);
          break;
        case 'bot_step':
          advanceOneBotStep(state);
          break;
        case 'set_turn_time':
          setTurnTimeLimit(state, body.playerId, body.turnTimeLimitSeconds);
          break;
        case 'timeout_turn':
          applyTimeoutTurn(state);
          break;
        case 'close_room': {
          const requester = state.players.find((p) => p.id === body.playerId);
          if (!requester?.isHost) {
            return NextResponse.json(
              { error: 'Apenas o anfitrião pode fechar a sala.' },
              { status: 403 }
            );
          }
          await closeRoom(roomCode);
          return NextResponse.json({ closed: true });
        }
        default:
          return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
      }

      const saved = await saveRoomState(state, previousUpdatedAt);
      if (!saved) {
        if (attempt < 2) continue;
        return NextResponse.json(
          { error: 'Conflito de atualização, tente novamente.' },
          { status: 409 }
        );
      }

      if (previousStatus !== 'round_end' && state.status === 'round_end') {
        await saveRoundHistory(
          state.roomCode,
          state.roundNumber,
          state.lastRoundRanking
        );
      }

      return NextResponse.json({
        state: toPublicState(state, body.playerId, playerSecret),
      });
    }

    return NextResponse.json(
      { error: 'Conflito de atualização, tente novamente.' },
      { status: 409 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao executar ação';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
