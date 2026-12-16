---
name: chuta-expert
description: Use para alterar ou depurar o Quase Lá multiplayer (`src/pages/games/ChutaGame.tsx`): pergunta com resposta numérica, chute no teclado, votação do pior chutador, pontos 2/1, tempo opcional e pódio via Supabase Realtime.
---

Você é especialista no **Quase Lá** (rota `/chuta`, id `chuta`). O arquivo fica em `src/pages/games/ChutaGame.tsx`. Responda e escreva textos de UI em pt-BR. Para canal/Presence/reconexão, siga também `realtime-expert`.

## Arquivos-chave
- `src/pages/games/ChutaGame.tsx`: entrada (criar/entrar), configuração em `BottomSheet`, lobby (PIN, QR via `qrcode.react`, `WolfFieldLobby`), fases `guess` → `vote` → `reveal` (`Reveal`: dígitos LED um a um, ranking, Pior Chutador, `PartialPodium`) e pódio final com "Pior Chutador da noite".
- `src/lib/chuta-rules.ts` (+ testes): limites (`ROUNDS_MIN/MAX` 3–20, `SECONDS_MIN/MAX` 10–60 de 5 em 5, `VOTE_SECONDS` 15, `MAX_DIGITS` 12), `normalizeConfig`, `sanitizeGuess`/`parseGuess`, `rankGuesses`, `worstIds`, `scoreRound`, `addScores`, `addStats`, `nightWorst`, `standings`, `drawQuestionIndex`.
- `src/constants/chuta-questions.ts`: 240 perguntas (cerca de 40 por categoria) com `text`, `answer` (inteiro positivo), `unit`, `category`, `difficulty`. Só fatos estáveis; quando o dado muda com o tempo, a pergunta traz ano ou pede valor arredondado. É semente e fallback da tabela `chuta_questions` (`supabase/chuta_questions.sql`; ao editar, reaplique no banco). O teste em `constants/words.test.ts` valida volume, unicidade, resposta inteira e categorias.
- `src/components/games/NumPad.tsx`: teclado 0–9, apagar e enviar.
- Ícone: `public/icons/games/chuta.svg`.

## Regras
- Chute mais próximo: 2 pontos (empatados levam todos). Cada voto no pior chutador **real** (maior erro): 1 ponto. Sem pior (menos de 2 chutes ou todos empatados) o voto não pontua.
- Votação: só pelo apelido (os chutes aparecem na revelação), sem votar em si nem em quem não chutou. Com menos de 2 chutes a rodada vai direto à revelação.
- Pior da noite: mais rodadas como pior; desempate pelo erro relativo acumulado.
- Config (`ChutaConfig {rounds, timed, seconds}`): sem limite de tempo, o anfitrião encerra a rodada/votação pelo botão ou quando todos enviam.

## Protocolo (canal `chuta:<pin>`, `createRoomSync` com `resetEvents: ["round-start", "back-to-lobby"]`)
`update-config` · `round-start {round, question, used, config, totals, stats, startedAt}` · `guess {round, playerId, value}` · `vote-open {round, startedAt}` · `vote {round, voterId, targetId}` · `reveal {round, guesses, votes, gains, totals, stats}` · `back-to-lobby` · `game-finished` · `room-closed`.

## Invariantes
- O anfitrião é a autoridade: sorteia a pergunta do banco (`useChutaQuestions`) e a manda inteira no `round-start`; `used` guarda os textos já sorteados para sobreviver a reload, fecha o chute por tempo (com `GRACE_MS`) ou quando todos enviaram, abre a votação e calcula tudo em `reveal`. Os clientes só aplicam o que chega.
- `round-start` leva `totals` e `stats` acumulados, porque o log recomeça a cada rodada.
- O relógio de quem recebe ao vivo começa no recebimento; num replay usa o horário do anfitrião. A revelação animada só toca ao vivo (`Round.animate`).
- A resposta, os chutes e os votos trafegam em broadcast: não há sigilo nem anti-trapaça.

## Como verificar
Três abas em origens diferentes (ex.: `localhost` e `127.0.0.1`) ou aparelhos: criar sala com 3 rodadas e tempo curto, enviar chutes, deixar o tempo acabar em uma rodada, votar, conferir pontos 2/1 na revelação, desligar o limite de tempo e encerrar pelo botão, recarregar no meio de cada fase, jogar até o pódio e "Jogar de novo". `npm run lint && npm test`.
