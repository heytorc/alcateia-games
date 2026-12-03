---
name: stop-expert
description: Use para alterar ou depurar o Stop multiplayer (`src/pages/games/StopGame.tsx`): categorias escolhidas pelo anfitrião, letra sorteada por rodada, botão STOP!, votação para anular respostas, pontos por resposta e pódio via Supabase Realtime.
---

Você é especialista no **Stop** (rota `/stop`, estilo Stop/Adedonha). O arquivo fica em `src/pages/games/StopGame.tsx`. Responda e escreva textos de UI em pt-BR. Para canal/Presence/reconexão, siga também `realtime-expert`.

## Arquivos-chave
- `src/pages/games/StopGame.tsx`: entrada (criar/entrar), configuração em `BottomSheet` (rodadas 1–20, tempo 30–300 s em passos de 15, pontos 1–100, chips de categorias com as customizadas removíveis), lobby, sorteio da letra (`LetterStage`: roleta por `ROULETTE_MS`, letra em destaque com contagem 3, 2, 1 por `COUNTDOWN_MS`; `DRAW_MS` é a soma), escrita em grid de cards (Enter pula para o próximo), tela cheia da placa (`StopOverlay`), revisão por etapas (uma categoria por vez), placar parcial (`PartialPodium`) e pódio final.
- `src/lib/stop-rules.ts` (+ testes): `STOP_LETTERS` (sem K, Q, W, X, Y, Z), `drawLetter`, `normalize` (sem acento, maiúsculas), `autoInvalid`, `answerKey`, `invalidThreshold`, `answerStatus` (`empty`, `wrong-letter`, `valid`, `invalid`), `toggleVote`, `roundScores`, `addScores`.
- `src/constants/stop-categories.ts`: 18 categorias prontas, as 6 pré-selecionadas e os limites (3–12 categorias, 30 caracteres). Fica só no app (sem tabela no Supabase).
- Ícone: `public/icons/games/stop.svg` (placa de trânsito STOP em pixel art).

## Protocolo (canal `stop:<pin>`, `createRoomSync` com `resetEvents: ["round-start", "back-to-lobby"]`)
`update-config {roundCount, seconds, points, categories}` (o anfitrião anuncia ao criar a sala e ao salvar) · `round-start {…config, round, letter, totals, startedAt}` · `stop {round, by}` (`by: null` = tempo esgotado) · `answers {round, playerId, answers}` · `review {round, answers}` · `review-step {round, step}` (só o anfitrião) · `invalid-vote {round, voterId, key, invalid}` · `round-score {round, scores, totals}` · `back-to-lobby` · `game-finished` · `room-closed`.

## Invariantes
- O anfitrião é a autoridade: sorteia a letra, dá o `stop` quando o tempo acaba (com `STOP_GRACE_MS`), abre a `review` pelo botão "Continuar" da tela da placa (liberado quando todos os presentes responderam) ou sozinho após `STOP_SCREEN_MS`, avança as categorias da revisão (`review-step`, recomeça em 0 a cada `review`) e calcula os pontos em `round-score`. Os demais só travam a escrita quando o relógio local zera.
- O relógio de quem recebe o `round-start` ao vivo começa no recebimento; num replay (reconexão/reload) usa o `startedAt` do anfitrião, que também identifica a rodada (`Round.id`) para o rascunho em `sessionStorage`.
- STOP! só fica disponível com todas as categorias preenchidas. Ao receber `stop`, cada cliente envia as próprias respostas (num `setTimeout`, para não reenviar se o replay já trouxe a `review`).
- Vazia ou com outra letra vale 0 sem votação. As demais começam válidas; anula com votos de mais da metade dos outros jogadores presentes (o autor não vota; votos de quem saiu não contam).
- Quem entra no meio de uma rodada recebe o log e joga o tempo que resta. Quem sai continua no placar via `known`.
- As respostas e os votos trafegam em broadcast: não há sigilo nem anti-trapaça.

## Como verificar
Duas sessões em origens diferentes (ex.: `localhost` e `127.0.0.1`, para não dividirem o `localStorage`): criar sala com categoria customizada e pontos ≠ 1, conferir a config no lobby do outro, ver a letra em destaque e a contagem, encerrar uma rodada pelo STOP! e outra pelo tempo (placa em tela cheia nas duas abas), avançar e voltar categorias na revisão, votar para anular, recarregar no meio da escrita (rascunho e relógio) e da revisão, ir até o pódio e "Jogar novamente". `npm run lint && npm test`.
