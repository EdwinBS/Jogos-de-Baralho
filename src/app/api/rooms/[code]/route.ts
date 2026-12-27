import { NextResponse } from 'next/server';
import { toPublicState } from '@/games/presidente/engine';
import { getRoomState } from '@/lib/db';

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const { searchParams } = new URL(request.url);
    const playerId = searchParams.get('playerId');
    const secret =
      searchParams.get('secret') ?? request.headers.get('x-player-secret');

    const state = await getRoomState(code.toUpperCase());
    if (!state) {
      return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 });
    }

    return NextResponse.json({ state: toPublicState(state, playerId, secret) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao carregar sala';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
