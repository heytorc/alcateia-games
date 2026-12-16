// @ts-check
// Lobo do lobby (WolfFieldLobby), pose "sitting", em pixelcore: quadrúpede paramétrico sentado, luz de cima à
// esquerda, ciclo de 1,92 s (LOOP_MS.sitting) com respiração, rabo, orelha e piscada em passos inteiros.
// Mantém a identidade do lobo atual: pelagem cinza-azulada, focinho e peito claros, patas marrons, ponta do rabo
// e estrela na testa em ciano neon. Sem camada de fundo: o céu sai numa cor só e vira transparência no GIF.
import { createApp, setFrame, withUrlEnv, rampFrom, buildPalette, registerPalette, sheetEnv, actorBoxFrom, actorBoxes,
  createQuadruped, loopSway, loopBump, loopBlink, cycle, Z } from './engine/pixelcore.js';
import { RAMPS } from './palette-spec.js';

const FRAME = { width: 32, height: 32 };                     // px:size
setFrame(FRAME.width, FRAME.height);
const Q = new URLSearchParams(location.search);
const MODE = Q.get('mode') || 'sit';
const T = Number(Q.get('T')) || 1.92;                       // segundos: o LOOP_MS da pose no lobby
const KEY = /** @type {[number, number]} */ ([-0.55, -0.83]);

const R_ = (/** @type {keyof typeof RAMPS} */ k) => rampFrom(RAMPS[k].anchors, RAMPS[k].steps);
const FUR = R_('fur'), CYAN = R_('cyan'), NIGHT = R_('night');
const COAT = FUR.slice(1, 5);                                // 4 tons de pelagem
const BELLY = FUR.slice(3, 6);                               // focinho e peito claros
const PAW = rampFrom([0x2a1408, 0x6e3e1c, 0xa86a34], 3);     // patas marrons do lobo atual
const OUTLINE = NIGHT[0];
registerPalette('wolf', buildPalette({ ramps: [FUR, CYAN, NIGHT, PAW] }));
const ENV = withUrlEnv({ palette: 'wolf', ...sheetEnv({ key: KEY }) });

const wolf = createQuadruped({
  L: 17, coat: COAT, belly: BELLY, dark: PAW, outline: OUTLINE, light: KEY, z: Z.ACTOR, shadow: false,
  legs: 0.4, headSize: 0.3, snout: 0.6, ears: 'up', earLen: 0.85, tailLen: 0.55, tailW: 0.12,
  parts: { tip: { ramp: CYAN, layer: 'back', flat: true }, star: { ramp: CYAN, layer: 'head', flat: true } },
  add(fig, J, layer) {
    if (layer === 'back') fig.ellipse(J.tailU - 2.2, J.tailV - 1.6, 1.6, 1.4, fig.part.tip);       // ponta do rabo
    if (layer === 'head') fig.ellipse(J.headU - J.headR * 0.35, J.headV + J.headR * 0.8, 0.6, 0.6, fig.part.star); // estrela
  },
});

/** @param {any} app */
const scene = (app) => ({
  camera: { x: 0, y: 0 },
  enter() {
    app.renderer.setEnvironment(ENV);
    app.renderer.preloadPalette('wolf');
  },
  /** @param {any} r */
  render(r) {
    const t = r.time, p = wolf.pose;
    p.mode = MODE === 'walk' ? 'walk' : /** @type {any} */ (MODE);
    if (MODE === 'walk') p.stride = cycle(t, T, 1);         // um passo completo por ciclo, no lugar
    p.turn = 1;
    p.breath = loopSway(t, T, 1);                            // sobe 1 px uma vez por ciclo
    p.tail = Math.round(Math.sin(cycle(t, T, 1) * Math.PI * 2) * 2) / 2;   // abana em meio-passos, fecha no ciclo
    p.ear = loopBump(t, T, 1, 0.6, 0.12);                    // uma torcida de orelha
    p.blink = loopBlink(t, T, 1, 2);
    wolf.build();
    wolf.draw(r, 17, 30);
    actorBoxFrom('wolf', wolf.fig, 17, 30, t);
  },
  drawUi() {},
  time() {},
  inspect: () => ({ warnings: [], loop: T }),
  boxes: () => actorBoxes(),
});

const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), ...FRAME, seed: 1,
  scenes: { main: scene }, initial: 'main' });
app.start();
