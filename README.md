# 🐺 Alcateia Games

Hub de jogos rápidos, mobile-first e instalável como PWA, no estilo "Neon Arcade" (pixel art, bordas neon e botões táteis). Publicado no GitHub Pages: <https://heytorc.github.io/alcateia-games/>.

## Jogos

- **Sorteio de letras:** histórico em grade, cores alternadas, animação, curto-circuito na borda, som de roleta e contagem regressiva opcional com campainha ao terminar.
- **Sorteio de peso:** faixa configurável, seletor entre gramas e quilos e resultados sem repetição na sessão ativa.
- **Cofre:** jogo em sala. Um código secreto tranca o cofre; todos digitam combinações ao mesmo tempo no teclado; os dígitos certos acendem em verde e os errados piscam em vermelho, com som de falha. Um contador mostra quanto tempo levou para abrir. Quem descobre o código primeiro abre o cofre; o pódio ordena por dígitos acertados e mostra o tempo de quem abriu. Dígitos configuráveis, acertos compartilhados ou individuais e vidas por participante opcionais (cada combinação errada custa uma vida; sem vidas, o jogador fica travado). Na rua da Home, o Cofre é o banco.
- **Mega senha:** gire o seletor de canais da TV para sortear palavras únicas do catálogo (tabela `words` do Supabase, com cópia local para uso offline) e preserva o histórico entre sessões até ser reiniciado.
- **Impostor:** sala multiplayer com uma palavra secreta, um impostor por rodada, sorteio de quem começa (se for o impostor, ele recebe uma palavra de apoio parecida com a secreta para disfarçar), votação, nova rodada pelo anfitrião e encerramento da sala.
- **Tempo certo:** sala multiplayer em que cada participante inicia e pausa seu cronômetro (toque no painel digital de LED, no formato mm:ss:cc) para atingir o tempo alvo. O desvio acumulado decide o pódio final; o anfitrião define rodadas, tempo máximo, precisão e se o cronômetro mostra o tempo enquanto roda ("Ver tempo").
- **Campo minado:** sala multiplayer em grade (padrão 6×10) em que os jogadores têm vidas e revelam casas por turnos, em rodadas com ordem sorteada a cada rodada; cada bomba atingida custa uma vida. Vence o último com vida; se as casas seguras acabarem com mais de um vivo, vence quem tiver mais vidas (iguais = empate). O anfitrião configura grade, vidas e bombas. _Em evolução:_ hoje o mapa de bombas é montado pelo anfitrião (com sorteio para os demais) e transmitido a todos.
- **Reflexo:** sala multiplayer em que o lobo encara o pote vazio; depois de uma espera aleatória (2 a 6 s) o bife aparece e cada jogador toca na tela o mais rápido possível. Tocar antes é largada falsa (2 s de punição) e demorar mais de 1,5 s conta como lento. Vence o menor tempo de reação acumulado, com pódio parcial entre rodadas.
- **Palavras proibidas:** jogo em sala. A cada rodada a ordem é sorteada e cada jogador recebe uma carta (palavra e proibidas; tabela `taboo_cards` do Supabase, com cópia local), descreve em voz alta e marca quem acertou. Pódio parcial ao fim de cada rodada.
- **Quem seria mais provável?:** sala multiplayer em que aparece uma pergunta (tabela `words`, jogo `provavel`, com cópia local) e cada um vota em quem da sala combina mais com ela, inclusive em si mesmo. A tela mostra quem já votou, mas não em quem; quando todos votam (ou o anfitrião decide), os votos são revelados. No fim, o placar mostra o mais votado da noite.
- **Batata quente:** sala multiplayer em que uma bomba com tempo oculto passa de mão em mão. Quem está com a batata (sempre visível) a passa de um de dois jeitos, definidos pelo anfitrião no lobby: **aleatório** (agita o celular ou toca na mesa, e o anfitrião sorteia o destino: nunca o portador atual e, com mais de 3 jogadores, nunca o anterior) ou **com mira** (segura o dedo na mesa, uma seta sai da bomba e, ao soltar sobre um jogador, a bomba é lançada nele; vale qualquer jogador, inclusive o anterior). O tempo da bomba é sorteado pelo anfitrião entre 3 s × N e 8 s × N (N = jogadores) e não aparece na tela de ninguém. A bomba é um sprite pixel art que respira, fica ao lado do portador, desliza até o próximo a cada passe e explode sobre o avatar de quem perdeu. Quem explode perde 1 ponto; o anfitrião escolhe de 1 a 20 rodadas no lobby e vence quem somar mais pontos.
- **Stop:** sala multiplayer no estilo Stop/Adedonha. O anfitrião escolhe de 3 a 12 categorias (18 prontas, como Nome, Animal e CEP, ou criadas na hora), as rodadas (1 a 20), o tempo de cada uma (30 a 300 s) e os pontos por resposta (1 a 100). Cada rodada sorteia uma letra sem repetir (sem K, Q, W, X, Y e Z), que aparece em destaque com uma contagem de 3 segundos antes de liberar os cards de resposta; quem preenche todas as categorias pode apertar **STOP!** e encerrar a rodada para todos, senão ela acaba no tempo. Nos dois casos, todos veem a placa de STOP em tela cheia e, depois de alguns segundos (ou quando o anfitrião toca em Continuar), começa a revisão, uma categoria por vez, que o anfitrião avança para a turma discutir cada pergunta. Na revisão, respostas vazias ou com outra letra são anuladas automaticamente e qualquer jogador toca numa resposta alheia para votar que ela não vale: com votos de mais da metade dos outros jogadores presentes, ela é anulada. Cada resposta válida vale os pontos da sala; pódio parcial entre rodadas e pódio final.
- **Quase Lá:** sala multiplayer de chutar números. Cada rodada traz uma pergunta de conhecimentos gerais com resposta numérica (240 perguntas em seis categorias) e todos chutam num teclado numérico. Depois a turma vota, só pelo apelido, em quem chutou pior. Na revelação, os dígitos da resposta acendem um a um: o chute mais próximo ganha 2 pontos e cada voto no pior chutador real vale 1. O anfitrião define de 3 a 20 rodadas e liga ou desliga o limite de tempo (10 a 60 s para chutar; a votação leva 15 s). Lobby com PIN e QR code, pódio parcial entre rodadas e, no fim, pódio, confete e o prêmio de Pior Chutador da noite.
- **Ordem silenciosa:** sala cooperativa (inspirada em The Mind): no nível N cada jogador recebe N cartas de 1 a 100 e o grupo precisa jogá-las em ordem crescente sem conversar; cada um só joga a sua carta mais baixa. Jogar enquanto outro tinha uma menor custa uma das 3 vidas e descarta as cartas menores. O último nível depende do número de jogadores (12 com 2, 10 com 3, 8 com 4 ou mais); o anfitrião distribui as cartas e valida as jogadas. Os jogadores ficam em volta de uma mesa de cartas: tocar na própria carta mais baixa a joga, e ela desliza até o centro; num erro, as cartas da rodada embaralham e reaparecem na ordem certa, com as fora de ordem em neon vermelho.

## Rua dos jogos

Abaixo do título da tela inicial fica uma rua neon dos anos 80 em pixel art 2.5D (`CityStreet`): céu, horizonte e prédios em camadas de parallax, com um lote por jogo (o Reflexo e a Batata quente ainda não têm o seu). Arraste para os lados (ou role na horizontal) para percorrer a rua e toque num lote para abrir o jogo; pelo teclado, Tab passa pelos jogos e a câmera acompanha. A grade de cards continua logo abaixo.

## Perfil e salas

A tela inicial exibe a configuração de perfil até o nome ser definido. Depois disso, nome e avatar ficam disponíveis na navbar e podem ser editados por um diálogo, que também define a transição de página. Além dos avatares sugeridos, o seletor permite escolher emojis personalizados e mantém os últimos 24 emojis únicos usados no armazenamento local.

Os jogos multiplayer (Impostor, Cofre, Tempo certo, Campo minado, Reflexo, Batata quente, Palavras proibidas, Quem seria mais provável?, Stop, Quase Lá e Ordem silenciosa) usam esse perfil automaticamente ao entrar em uma sala.

As salas abertas aparecem na tela de entrada de cada jogo multiplayer enquanto o anfitrião permanece no lobby. A descoberta acontece por Presence no Supabase Realtime (canal `rooms:<jogo>`), sem banco de dados adicional. Uma sala é identificada por um PIN, também aceito na URL (`?pin=`), e o app lembra a última sala para reconectar.

## Transição de página

Ao trocar de rota, um overlay neon cobre a tela e a nova página aparece por baixo dele. Há sete variantes (código em `src/components/transitions/PageTransition.tsx`, ids em `src/constants/transitions.ts`, estilos `.fx-*` em `src/styles.css`). O padrão é `laser`.

| id | Efeito |
|---|---|
| `line` ("Abdução") | Linha rosa trava no centro e expande na horizontal até a tela toda |
| `netflix` | Fitas de luz em leque e um “A” que atravessa a tela, como a abertura da Netflix |
| `tunnel` | Túnel de grade synthwave |
| `sign` | Letreiro neon piscando com flash RGB |
| `laser` (padrão) | Varredura laser da esquerda para a direita |
| `blinds` | Persianas com borda neon |
| `static` | Chuvisco de TV (a transição anterior) |

A escolha é feita no diálogo de perfil (clique no seu nome na navbar > "Transição de página") e fica salva no navegador (`localStorage`, chave `alcateia-games`, campo `transition`). Como atalho de desenvolvimento, `?fx=<id>` na URL (por exemplo `http://localhost:5173/alcateia-games/?fx=netflix`) também define a transição e `?fx=default` volta ao padrão. Para mudar o padrão do app, edite `DEFAULT_TRANSITION` em `src/constants/transitions.ts`. Com `prefers-reduced-motion` ativo, não há overlay, só um fade curto.

## Telas de erro

A rota inválida mostra a página 404, e um erro de execução em qualquer tela cai na página 500 (com a mensagem técnica). Os jogos multiplayer exibem as telas de offline, multiplayer indisponível (sem Supabase configurado) e sala encerrada. Componente: `src/components/ErrorPage.tsx`.

## Persistência local

Perfil, avatares personalizados, transição de página, configurações, preferência de som, histórico da Mega senha e a última sala ficam no `localStorage` (chave `alcateia-games`). Limpar os dados do site reinicia tudo.

## Stack

- **Framework**: React 18 + TypeScript + Vite, com React Router para as rotas
- **Styling**: Tailwind CSS v4 (usando `@theme inline` para paletas customizadas)
- **UI Components**: Shadcn UI (`src/components/ui/`)
- **Typography** (Google Fonts, importadas em `src/styles.css`):
  - `Share Tech Mono` (corpo)
  - `Silkscreen` (títulos e números, estética pixel de jogos: `.font-game-pixel`)
- **Estado**: Zustand para configurações e preferências
- **Realtime**: Supabase Realtime (Presence e Broadcast) para Impostor, Cofre, Tempo certo, Campo minado, Reflexo, Palavras proibidas, Quem seria mais provável?, Stop, Quase Lá e Ordem silenciosa
- **Animações**: `motion`
- **Validação**: Zod para configuração de salas
- **Utilitários**: `emoji-picker-react` (avatar personalizado) e `canvas-confetti` (celebrações)
- **PWA**: `vite-plugin-pwa` para manifest e service worker
- **Layout**: mobile-first, testado em larguras de até 420px e 760px

## Estrutura do projeto

```text
src/
  main.tsx, App.tsx, styles.css   entrada, rotas/transição e tema
  pages/            HomePage e pages/games/ (um arquivo por jogo)
  components/       Shell, GameHeader, ErrorPage, BottomSheet, NeonSlider, IconCounter, diálogos…; games/ (GameButton, CityStreet, DrawStage, DigitalTimer, PartialPodium, ChannelKnob, JoinRoomDialog, RoomDirectory…); ui/ = shadcn
  hooks/            useMediaQuery, useOnline, useRestoreRoom
  lib/              store (Zustand), realtime (Supabase), audio, utils (+ testes), cena da rua (`city-scene`), regras do Campo Minado, do Reflexo, da Batata quente, do Palavras Proibidas, do Quem seria mais provável?, do Stop, do Quase Lá e da Ordem silenciosa
  constants/        catálogos: games, palavras do Impostor e da Mega senha (fallback e semente da tabela `words`)
  hooks/            useWords (palavras via Supabase com cache), useOnline, useRestoreRoom, useMediaQuery
supabase/           words.sql (tabela de palavras com RLS de leitura)
public/             favicon, ícones PWA, og-image, ícones de jogos e GIFs dos lobos
```

Ficam só no disco, fora do repositório (`.gitignore`): `wolf-animations/` e `wolf-rpg/` (fontes dos GIFs de `public/wolves/`), `docs/` (experimentos de logo, ícones e mocks) e `src/pages/games/MineswecherGame.tsx` (jogo em construção, sem rota).

## Compartilhamento e instalação (metadata)

`index.html` define título, descrição, Open Graph e Twitter Card (banner `public/og-image.png`, 1200×630), favicon (`.svg`, `.ico`, `32px`) e `apple-touch-icon`. O manifest do PWA (`vite.config.ts`) usa `pwa-192x192.png`, `pwa-512x512.png` e `pwa-maskable-512.png`, nome curto "Alcateia" e abre em modo standalone.

- Os links de `og:image`/`og:url` precisam ser absolutos: `vite.config.ts` troca `%SITE_URL%` por `VITE_SITE_URL` (o workflow define a partir do dono/repositório; padrão `https://heytorc.github.io/alcateia-games/`). Para testar localmente com outro endereço: `VITE_SITE_URL=https://exemplo.com/ npm run build`.
- Redes sociais guardam a prévia em cache; após trocar o banner, force a atualização no debugger do Facebook/WhatsApp.
- O logo é um lobo em contorno neon com degradê vertical (rosa, roxo e ciano). `favicon.svg` é vetorial e os PNGs foram gerados por script local; mocks e variações ficam em `docs/mocks/` (fora do git). Se o logo mudar, regere os arquivos de `public/`.

## Desenvolvimento local

```bash
npm install
npm run dev
```

O comando de desenvolvimento escuta a rede local. Com todos os dispositivos conectados à mesma rede, abra o endereço indicado pelo Vite — por exemplo, `http://192.168.0.26:5173/alcateia-games/`. Não exponha esse servidor a redes não confiáveis.

Para investigar um erro no celular:

- **Android/Chrome:** conecte o dispositivo por USB e abra `chrome://inspect/#devices` no Chrome do computador.
- **iPhone/iPad/Safari:** habilite o Web Inspector em Ajustes > Safari > Avançado e use Develop > [dispositivo] no Safari do macOS.

## Multiplayer e Supabase

Os jogos de letras, peso, número e Mega senha funcionam sem configuração externa (as palavras usam a lista embutida; com Supabase configurado, vêm da tabela `words`). Para habilitar as salas online (Impostor, Tempo certo, Campo minado, Reflexo, Quem seria mais provável?, Stop e Ordem silenciosa), crie um projeto gratuito no Supabase, copie `.env.example` para `.env.local`, preencha os valores e rode `npm run dev` (ou passe as variáveis na linha de comando):

```bash
VITE_SUPABASE_URL=https://seu-projeto.supabase.co \
VITE_SUPABASE_ANON_KEY=sua-chave-publica \
npm run dev
```

Sem essas variáveis, os jogos multiplayer exibem a tela "Salas online fora do ar" (503). Não coloque uma service role key no frontend. As salas usam canais efêmeros; as tabelas são `words` (palavras do Impostor e da Mega senha e perguntas do Quem seria mais provável?, criada com `supabase/words.sql` e populada a partir de `src/constants/impostor-words.ts`, `password-words.ts` e `provavel-words.ts`) `taboo_cards` (cartas do Palavras proibidas, `supabase/taboo_cards.sql`, semente em `src/constants/taboo-cards.ts`) e `chuta_questions` (perguntas do Quase Lá, `supabase/chuta_questions.sql`, semente em `src/constants/chuta-questions.ts`). Sem elas o app usa as listas embutidas.

| Jogo | Canal | Eventos de Broadcast |
|---|---|---|
| Impostor | `impostor:<pin>` | `round-start` (`impostorId`, `word`, `firstId`, `hint`), `vote`, `end-round`, `room-closed` |
| Tempo certo | `time-game:<pin>` | `round-start`, `timer-start`, `round-score`, `game-finished`, `room-closed` |
| Campo minado | `campo-minado:<pin>` | `update_config`, `start_game`, `cell_click`, `turn_timeout`, `forfeit`, `reset_game`, `room-closed` |
| Reflexo | `reflexo:<pin>` | `update-config`, `round-start`, `round-score`, `podium-show`, `back-to-lobby`, `game-finished`, `room-closed` |
| Batata quente | `batata:<pin>` | `update-config` (`roundCount`, `passMode`), `round-start` (`passMode` junto), `holder`, `boom`, `game-end`, `back-to-lobby`, `pass-request` (`from`, `to?`; do portador ao anfitrião, fora do log), `room-closed` |
| Quem seria mais provável? | `provavel:<pin>` | `update-config`, `round-start`, `vote`, `reveal`, `back-to-lobby`, `game-finished`, `room-closed` |
| Palavras proibidas | `proibidas:<pin>` | `update-config`, `round-start`, `turn-result`, `back-to-lobby`, `game-finished`, `room-closed` |
| Stop | `stop:<pin>` | `update-config` (também anunciado ao criar a sala), `round-start` (`letter`, categorias, tempo, pontos, `totals`, `startedAt`), `stop` (`by`, ou `null` no fim do tempo), `answers`, `review` (respostas de todos), `review-step` (categoria em discussão), `invalid-vote`, `round-score`, `back-to-lobby`, `game-finished`, `room-closed` |
| Quase Lá | `chuta:<pin>` | `update-config` (também anunciado ao criar a sala), `round-start` (`question`, `used`, config, `totals`, `stats`, `startedAt`), `guess`, `vote-open`, `vote`, `reveal` (chutes, votos, ganhos e placar), `back-to-lobby`, `game-finished`, `room-closed` |
| Cofre | `number:<pin>` | `update-config`, `start` (`code`, `startedAt`, `playerIds`, vidas), `guess` (`ms`), `back-to-lobby`, `room-closed` |
| Ordem silenciosa | `ordem:<pin>` | `state` (estado completo, do anfitrião), `sync-request`, `play-request`, `room-closed` |

Todos os jogos, exceto a Ordem silenciosa, também trocam `sync-request` e `replay`: quem volta do segundo plano pede ao anfitrião o log de eventos da rodada e se atualiza (ver `src/lib/room-sync.ts`). Presence mantém a lista de jogadores em cada canal. Como os eventos partem dos clientes, não há garantia de sigilo ou anti-trapaça (por exemplo, a palavra do Impostor é transmitida a todos os participantes).

**Tempo certo:** quem cria a sala define entre 1 e 20 rodadas (5 por padrão), o tempo máximo sorteável (5 a 120 segundos), a precisão do alvo (segundos ou centésimos, exibidos com duas casas) e se o cronômetro mostra o tempo enquanto roda ("Ver tempo"). Os tempos-alvo não se repetem durante a mesma partida. A rodada só avança após todos os participantes finalizarem suas tentativas. O criador pode encerrar a sala, desconectando os participantes.

**Impostor:** o criador pode sortear uma nova rodada com nova palavra, novo impostor e novo primeiro a falar, ou encerrar a sala para todos os participantes. A palavra de apoio é uma vizinha da secreta na lista da categoria (`pickHint`, `src/lib/impostor-rules.ts`).

**Campo minado:** a vez do jogador é destacada (banner, borda rosa pulsando, vibração e som) e a grade dos demais fica esmaecida. A sala pode ligar um tempo por jogada (5 a 60 s, desligado por padrão): ao esgotar, o jogador perde uma vida e a vez passa.

**Batata quente:** o anfitrião é a autoridade: valida o pedido de passe (no modo com mira, também que o alvo esteja na sala), sorteia o destino no modo aleatório e dispara a explosão. O tempo da bomba fica só na memória do anfitrião (não vai em evento nem no log de ressincronização); é sigilo de interface, não anti-trapaça, e se o anfitrião recarregar no meio da rodada o tempo é sorteado de novo no mesmo intervalo. O agito usa `DeviceMotion` (no iOS pede permissão num toque, só em HTTPS), mantém a tela acesa com Wake Lock e tem o toque na mesa como alternativa sempre disponível (no modo com mira o agito fica desligado; a mesa não rola a página enquanto se está com a batata); a vibração só funciona no Android.

**Reflexo:** cada fase (espera, bife, comendo, triste) mostra uma única cena do lobo por vez.

## Scripts

```bash
npm run lint   # typecheck (tsc -p tsconfig.app.json, falha em imports não usados)
npm test       # testes dos geradores, formatadores e catálogo de palavras
npm run build  # build PWA de produção
npm run preview # serve o build para testar PWA/offline
```

Os testes cobrem `src/lib/utils.ts`, as regras do Campo Minado (`src/lib/campo-minado-rules.ts`), do Reflexo (`src/lib/reflexo-rules.ts`), da Batata quente (`src/lib/batata-rules.ts`), do Palavras proibidas (`src/lib/proibidas-rules.ts`), do Quem seria mais provável? (`src/lib/provavel-rules.ts`), do Stop (`src/lib/stop-rules.ts`), do Quase Lá (`src/lib/chuta-rules.ts`) e da Ordem silenciosa (`src/lib/ordem-silenciosa-rules.ts`), além dos catálogos de palavras, cartas e perguntas; a lógica dos jogos e do Realtime é validada manualmente (use duas abas ou dispositivos para o multiplayer).

## Publicação no GitHub Pages

O workflow em `.github/workflows/deploy.yml` roda a cada push em `main` (ou manualmente), faz `npm ci`, `npm run lint`, `npm test` e `npm run build`, copia `dist/index.html` para `dist/404.html` (fallback das rotas da SPA) e publica `dist` no GitHub Pages. Em Settings > Pages, escolha **GitHub Actions** como fonte. O Vite está configurado para o caminho `/alcateia-games/`, que corresponde ao nome atual do repositório. Se o repositório for renomeado, ajuste `base` em `vite.config.ts`.

### Variáveis do Supabase no pipeline

O `.env` local nunca vai para o repositório (`.gitignore`; só `.env.example` é versionado) nem para o runner. No deploy, o workflow lê `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` de `${{ vars.* }}` e as repassa ao `npm run build`, que as embute no bundle. Cadastre-as em Settings > Secrets and variables > Actions > **Variables** (não em Secrets). Um passo anterior ao build falha com mensagem clara se alguma estiver vazia, para não publicar o site com o multiplayer desligado sem aviso.

A chave `sb_publishable_…` (ou anon) fica visível no JavaScript do site publicado, por desenho: ela é pública. Nunca use `service_role` nem `sb_secret_…` no frontend; se uma chave secreta vazar, gire-a no painel do Supabase.
