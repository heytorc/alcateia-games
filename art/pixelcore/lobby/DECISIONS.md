# Decisões — ambientação do lobby (WolfFieldLobby)

- **Deliverable:** loop de fundo para o lobby, 4 variações para aprovação, em Canvas 2D com pixels inteiros (mesmo caminho
  dos pilotos da rua, portável para `src/components/games/`). Página: `art/pixelcore/lobby/index.html`.
- **Frame:** o hero ocupa a largura da tela, 300 px de altura a partir de 640 px e 240 px abaixo. Escala 2 (um px de arte = 2 px
  CSS), igual à dos GIFs dos lobos (arte 64 px mostrada a 128 px): 480×150 no desktop (960 px), 210×120 no celular (420 px).
  A cena é paramétrica na largura (o app a desenha para qualquer viewport). Câmera fixa, vista lateral.
- **Input:** só palavras ("alterar a ambientação do lobby"); o lobby atual (campo de floresta à noite, lua, lobos
  teleportando) é a autoridade para o que precisa caber: os lobos andam nas faixas a 3, 9 e 15 % da base, então o chão
  ocupa os 30 % de baixo (horizonte do chão a 0,70 H) e nada claro e cheio de detalhe fica atrás das etiquetas.
- **Planos (todas):** céu (z mais longe, mais claro perto do horizonte) · fundo longe (serras/cidade, névoa forte, 1–2 tons) ·
  meio (linha de árvores/rocha, 2–3 tons, borda iluminada pela luz principal) · chão de jogo (onde andam os lobos, calmo,
  textura baixa) · perto (tufos/pedras nas bordas, 2–3 tons). O escuro mais escuro fica no topo do céu e nas sombras do
  plano do meio; o claro mais claro é a fonte de luz de cada variação (lua, fogo, janelas, aurora).
- **Variações:**
  1. **Clareira da lua** — evolução do atual: lua grande com crateras e halo em degraus, três planos de pinheiros
     (cada um sorteado, nunca repetido), contorno de luar no lado da lua, névoa em faixas, campo com tufos e vaga-lumes
     (luzes reais, acendem o entorno).
  2. **Fogueira** — acampamento: fogueira no centro como luz local (rampa `litOrange`, cai com a distância e tremula em
     passos de 120 ms), pedras e toras, barraca e árvores com o lado voltado ao fogo aceso, faíscas subindo.
  3. **Mirante neon** — topo de penhasco sobre a cidade da Home: céu magenta da rua, skyline com janelas rosa/ciano/ouro,
     holofotes girando, rochas com contraluz rosa da cidade, torre de rádio com luz vermelha piscando.
  4. **Aurora na tundra** — cortinas de aurora verde→ciano→rosa ondulando, serras nevadas, lago congelado refletindo o
     céu, chão de neve com montes, pinheiros com neve e flocos caindo.
- **Luz:** calculada por px em passos da rampa (nunca pintada no albedo, nunca degradê contínuo, nunca blur/alfa);
  luz local usa a rampa misturada (`lit*`) para a poça não virar anéis cinza.
- **Movimento:** tick de 1/60 s, poses seguradas (estrelas 3 níveis, névoa, vaga-lumes, chamas, faíscas, holofotes,
  aurora, neve); tudo em px inteiros. `prefers-reduced-motion`: quadro parado.
- **Paleta:** só as rampas de `palette-spec.js` (≤ 256 cores); acento raro por variação (ouro dos vaga-lumes, fogo,
  neon da cidade, verde da aurora).
- **Fora do escopo:** os lobos (GIFs atuais, só sobrepostos para julgar a composição), o efeito de teleporte e as etiquetas
  (mantidos como estão). Nada copiado de jogo existente.
