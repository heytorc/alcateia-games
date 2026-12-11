---
name: batata-expert
description: Use para alterar ou depurar a Batata Quente multiplayer (`src/pages/games/BatataGame.tsx`): bomba com tempo oculto, passe por agito do celular, sorteio do próximo portador, placar por rodadas e pódio via Supabase Realtime.
---

Você é especialista na **Batata Quente** (rota `/batata`). O arquivo fica em `src/pages/games/BatataGame.tsx`. Responda e escreva textos de UI em pt-BR. Para canal/Presence/reconexão, siga também `realtime-expert`.

## Arquivos-chave
- `src/pages/games/BatataGame.tsx`: lobby (rodadas, 1–20, Zod), rodada com `BatataTable`, tela de explosão com `PartialPodium` (`higherIsBetter`) e pódio final.
- `src/lib/batata-rules.ts` (+ testes): `drawFuseMs` (3 s × N a 8 s × N), `pickNextHolder`, `applyBoom`, `finalRanking`, `isShake`/`shakeMagnitude` e as constantes (`PASS_COOLDOWN_MS`, `SHAKE_THRESHOLD`…).
- `src/components/games/BatataTable.tsx`: jogadores em roda (ordenados por id, igual em todos os aparelhos), bomba `PixelBomb` (sprite 16×16 que "respira") junto ao avatar do portador, que desliza até o novo portador a cada passe; na explosão a bomba some e o avatar explode (`Blast`). A tela de jogo e a de explosão são o mesmo trecho em `BatataGame`, para a mesa não remontar e a explosão ocorrer onde a bomba estava. Sem animação com `prefers-reduced-motion`.
- `src/hooks/useShake.ts` (`devicemotion`, permissão no iOS) e `src/hooks/useWakeLock.ts` (tela acesa durante a rodada).
- `public/icons/games/batata.svg`. O jogo fica fora da rua da Home (`lotSpec.batata = null`).

## Protocolo (canal `batata:<pin>`)
- **Presence:** `{name, avatar, pin}`.
- **Broadcast:** `update-config {roundCount, passMode}` · `round-start {round, totalRounds, holder, scores, passMode}` · `holder {holder, previous}` · `boom {holder, scores}` · `game-end {scores}` · `back-to-lobby` · `room-closed`. `pass-request {from, to?}` vai do portador ao anfitrião e **não** entra no log.
- `resetEvents`: `round-start` e `back-to-lobby`. O placar viaja em `round-start`/`boom`/`game-end` porque o log recomeça a cada rodada.

## Invariantes
- O anfitrião é a autoridade: valida que `pass-request.from` é o portador, sorteia o destino e dispara a explosão. Nunca excluir a si mesmo do sorteio por ser anfitrião; ele processa o próprio passe localmente (o Realtime não devolve o próprio broadcast).
- O tempo da bomba (`fuseTimer`) vive só numa ref do anfitrião: não vai para estado, tela, payload nem log. Ao recarregar no meio da rodada, `resumeFuse` sorteia outro tempo dentro do mesmo intervalo. Isso esconde o tempo só na interface; o console do anfitrião o revela e não há anti-trapaça (ver CLAUDE.md).
- Destino do passe (`passMode`, definido no lobby e repetido no `round-start`): em `random`, nunca o portador atual e, com mais de 3 jogadores, nunca o anterior (`pickNextHolder`); em `aim`, o `to` do pedido vale se estiver na sala e não for o portador (`canPassTo`), inclusive o anterior, e pedido sem `to` é ignorado. A mira (`pickAimTarget`, coordenadas em % da mesa) fica toda em `BatataTable`; o agito só passa no modo `random`. Se o portador sai da sala, `reassignIfGone` sorteia o próximo.
- Handlers idempotentes: com `meta.replay` não tocam som nem vibram.
- Quem recebe a batata ignora o agito por `PASS_COOLDOWN_MS`, senão o agito de quem passou repassa na hora. O toque na mesa (`onPass`, `touch-none` para não rolar a página) é obrigatório como alternativa ao agito no modo `random` (iOS sem permissão, desktop, sensor ruim).
- Segurar na mesa não pode selecionar texto nem abrir o menu do toque longo: a mesa e a seção da rodada são `select-none`, e `BatataTable` bloqueia `mousedown`, `contextmenu`, `dragstart` e `selectstart` (durante a mira). Não troque isso por canvas: a seta é um SVG sobre a mesa.
- `Wake Lock` e vibração são melhoria: falhas são silenciosas.

## Como verificar
Duas ou mais abas na mesma sala (o agito só em celular real; no desktop clique na mesa; para a mira, simule `pointerdown`/`pointermove`/`pointerup` na mesa ou arraste com o mouse; a bomba dura no mínimo 3 s × N, então teste com a rodada recém-iniciada): criar sala com N rodadas, iniciar, passar a batata, conferir o destino, a explosão após o mínimo de 3 s × N, o placar, o pódio final, reload do anfitrião e de um convidado no meio da rodada, encerrar a sala. `npm run lint && npm test`.
