# Jogos de Baralho

Jogos de baralho multiplayer online para jogar com os amigos ou contra bots, direto no navegador.

Acesse em produção: https://jogos-baralho.vercel.app

## Jogos disponíveis

### Presidente
- **Jogadores:** 4 a 8 (com suporte a bots para completar a mesa)
- **Baralho:** 52 cartas (A até K, sem Coringa). Quando a divisão não é exata, as cartas sobressalentes ficam fora da rodada.
- **Regras:** Jogue 1 carta, dupla, tripla ou quadra de valor maior que a mesa atual. Quem jogar **K** ou vencer a volta fecha a mesa e abre a próxima.
- **Cargos (a partir da 2ª rodada):** Presidente, Vice-Presidente, Vice-Contribuidor e Contribuidor, com fase de troca de cartas entre os cargos.

## Stack
- Next.js (App Router) + TypeScript + Tailwind CSS
- PostgreSQL (Neon) para persistência das salas
- Hospedagem na Vercel

## Créditos
- Design das cartas (costa vermelha e frentes): [Public Domain and CC0 Playing Cards](https://github.com/AustinGabriel/Public-Domain-and-CC0-Playing-Cards) por AustinGabriel.
