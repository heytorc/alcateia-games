import { useEffect, useState } from "react";
import type { PointerEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { pickAimTarget, type PassMode, type Point, type Scores } from "@/lib/batata-rules";
import type { PlayerListItem } from "@/components/games/PlayerList";

type BatataTableProps = {
  players: PlayerListItem[];
  selfId: string;
  /** Quem está com a batata (sempre visível). */
  holderId: string | null;
  /** Quem explodiu: a bomba some e o avatar explode. */
  explodedId: string | null;
  scores: Scores;
  /** Como a bomba passa: toque na mesa (`random`) ou segurar, mirar e soltar em um jogador (`aim`). */
  passMode?: PassMode;
  /** Presente só para quem segura a batata. Na mira, recebe o id do jogador escolhido. */
  onPass?: (targetId?: string) => void;
};

const RADIUS_PERCENT = 38;
/** A bomba fica neste ponto do caminho do centro até o avatar do portador (1 = em cima do avatar). */
const BOMB_REACH = 0.58;
/** Pixels do sprite da bomba (16×16): K corpo, S sombra, H brilho, F pavio, Y/O faísca. */
const BOMB_ROWS = [
  "...........Y....",
  "..........YOY...",
  "...........Y....",
  "..........F.....",
  ".....KKKKKK.....",
  "...KKKKKKKKKK...",
  "..KKKKKKKKKKKK..",
  "..KHHKKKKKKKKK..",
  "..KHKKKKKKKKKK..",
  "..KKKKKKKKKKKK..",
  "..KKKKKKKKKSSK..",
  "..KKKKKKKKSSSK..",
  "..KKKKKKSSSSSK..",
  "...KKKSSSSSSK...",
  ".....KSSSSK.....",
  "................",
];
const BOMB_COLORS: Record<string, string> = {
  K: "#3b3f9e",
  S: "#1c1f5e",
  H: "#a9c4ff",
  F: "#c9a26b",
  Y: "#ffd23f",
  O: "#ff9f43",
};
const SPARK = new Set(["Y", "O"]);

const bombRects = (sparkOnly: boolean) =>
  BOMB_ROWS.flatMap((row, y) =>
    [...row].flatMap((cell, x) =>
      cell !== "." && SPARK.has(cell) === sparkOnly ? [<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={BOMB_COLORS[cell]} />] : [],
    ),
  );

/** Bomba em pixel art que "respira" (cresce e encolhe, como as do Bomberman) com a faísca do pavio piscando. */
function PixelBomb({ animated }: { animated: boolean }) {
  return (
    <motion.svg
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="size-12 drop-shadow-[0_0_6px_#ff3ea5] sm:size-14"
      style={{ transformOrigin: "50% 75%" }}
      animate={animated ? { scale: [1, 1.16, 1] } : undefined}
      transition={{ duration: 0.9, repeat: Infinity, ease: "easeInOut" }}>
      {bombRects(false)}
      <motion.g
        animate={animated ? { opacity: [1, 0.25, 1] } : undefined}
        transition={{ duration: 0.3, repeat: Infinity, ease: "linear" }}>
        {bombRects(true)}
      </motion.g>
    </motion.svg>
  );
}

const PARTICLES = Array.from({ length: 12 }, (_, index) => {
  const angle = (index / 12) * Math.PI * 2 + (index % 2) * 0.2;
  const distance = 62 + (index % 3) * 18;
  return {
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance,
    color: ["#ffd23f", "#ff9f43", "#ef4444"][index % 3]!,
    turn: index % 2 ? 180 : -180,
  };
});

/** Explosão sobre o avatar: bola de fogo que se expande, anel de choque e faíscas em pixels. */
function Blast() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 z-20">
      <motion.span
        className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ffd23f]"
        style={{ width: 60, height: 60, boxShadow: "0 0 24px 8px #ff6b35" }}
        initial={{ scale: 0.2, opacity: 1 }}
        animate={{ scale: [0.2, 2.2, 3], opacity: [1, 0.9, 0] }}
        transition={{ duration: 0.75, ease: "easeOut" }}
      />
      <motion.span
        className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-[#ef4444]"
        style={{ width: 60, height: 60 }}
        initial={{ scale: 0.4, opacity: 1 }}
        animate={{ scale: [0.4, 3.6], opacity: [1, 0] }}
        transition={{ duration: 0.8, ease: "easeOut", delay: 0.05 }}
      />
      {PARTICLES.map((particle, index) => (
        <motion.span
          key={index}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ width: 7, height: 7, backgroundColor: particle.color }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
          animate={{ x: particle.x, y: particle.y, opacity: [1, 1, 0], rotate: particle.turn }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />
      ))}
    </span>
  );
}

/** Seta da mira: da bomba até o dedo ou, com alvo, até o jogador mirado. Coordenadas em % da mesa (viewBox 100). */
function AimArrow({ from, to, locked }: { from: Point; to: Point; locked: boolean }) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const base = { x: to.x - cos * 4.5, y: to.y - sin * 4.5 };
  const color = locked ? "#22d3ee" : "#ff3ea5";
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[5] size-full"
      style={{ filter: `drop-shadow(0 0 2px ${color})` }}>
      <line
        x1={from.x}
        y1={from.y}
        x2={base.x}
        y2={base.y}
        stroke={color}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray={locked ? undefined : "3 2.4"}
      />
      <polygon
        fill={color}
        points={`${to.x},${to.y} ${base.x - sin * 2.8},${base.y + cos * 2.8} ${base.x + sin * 2.8},${base.y - cos * 2.8}`}
      />
    </svg>
  );
}

/** Mesa da Batata Quente: os jogadores em roda (mesma ordem em todos os aparelhos) e a bomba junto ao portador. */
export function BatataTable({ players, selfId, holderId, explodedId, scores, passMode = "random", onPass }: BatataTableProps) {
  const reduceMotion = useReducedMotion();
  const [aim, setAim] = useState<Point | null>(null);
  const [keyTarget, setKeyTarget] = useState<string | null>(null);
  const ring = [...players].sort((a, b) => a.id.localeCompare(b.id));
  const slots = ring.map((player, index) => {
    const angle = (-90 + (360 * index) / ring.length) * (Math.PI / 180);
    return { player, x: 50 + RADIUS_PERCENT * Math.cos(angle), y: 50 + RADIUS_PERCENT * Math.sin(angle) };
  });
  const holderSlot = holderId && !explodedId ? slots.find((slot) => slot.player.id === holderId) : undefined;
  const origin: Point | undefined = holderSlot && {
    x: 50 + (holderSlot.x - 50) * BOMB_REACH,
    y: 50 + (holderSlot.y - 50) * BOMB_REACH,
  };
  const bomb = origin && { left: `${origin.x}%`, top: `${origin.y}%` };

  const aimMode = Boolean(onPass) && passMode === "aim";
  const candidates = slots.filter((slot) => slot.player.id !== holderId).map(({ player, x, y }) => ({ id: player.id, x, y }));
  const pointerTarget = aim && origin ? pickAimTarget(origin, aim, candidates) : null;
  const target = aimMode ? (aim ? pointerTarget : keyTarget) : null;
  const targetSlot = target ? candidates.find((candidate) => candidate.id === target) : undefined;
  const arrowTo = targetSlot ?? aim ?? undefined;

  // Perdeu a batata (ou a rodada acabou): cancela qualquer mira em andamento.
  useEffect(() => {
    if (!onPass) {
      setAim(null);
      setKeyTarget(null);
    }
  }, [onPass]);

  // Enquanto mira, nenhuma seleção de texto pode começar (nem fora da mesa) e a que existir é limpa.
  useEffect(() => {
    if (!aim) return;
    window.getSelection()?.removeAllRanges();
    const block = (event: Event) => event.preventDefault();
    document.addEventListener("selectstart", block);
    return () => document.removeEventListener("selectstart", block);
  }, [aim !== null]);

  // Um tique no aparelho cada vez que a mira muda de jogador.
  useEffect(() => {
    if (target && "vibrate" in navigator) navigator.vibrate(12);
  }, [target]);

  const toPoint = (event: PointerEvent<HTMLElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * 100, y: ((event.clientY - rect.top) / rect.height) * 100 };
  };

  const pointerHandlers = !onPass
    ? {}
    : aimMode
      ? {
          onPointerDown: (event: PointerEvent<HTMLElement>) => {
            event.preventDefault();
            try {
              // Mantém o arrasto mesmo quando o dedo sai da mesa.
              event.currentTarget.setPointerCapture(event.pointerId);
            } catch {
              // Sem captura a mira ainda funciona dentro da mesa.
            }
            setKeyTarget(null);
            setAim(toPoint(event));
          },
          onPointerMove: (event: PointerEvent<HTMLElement>) => {
            if (aim) setAim(toPoint(event));
          },
          onPointerUp: (event: PointerEvent<HTMLElement>) => {
            if (!aim) return;
            const released = origin ? pickAimTarget(origin, toPoint(event), candidates) : null;
            setAim(null);
            if (released) onPass(released);
          },
          onPointerCancel: () => setAim(null),
        }
      : {
          onPointerDown: (event: PointerEvent<HTMLElement>) => {
            event.preventDefault();
            onPass();
          },
        };

  const onKeyDown = !onPass
    ? undefined
    : (event: React.KeyboardEvent<HTMLElement>) => {
        if (!aimMode) {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          if (!event.repeat) onPass();
          return;
        }
        const index = candidates.findIndex((candidate) => candidate.id === keyTarget);
        if (event.key === "ArrowRight" || event.key === "ArrowDown") {
          event.preventDefault();
          setKeyTarget(candidates[(index + 1) % candidates.length]?.id ?? null);
        } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
          event.preventDefault();
          setKeyTarget(candidates[(index - 1 + candidates.length) % candidates.length]?.id ?? null);
        } else if (event.key === "Escape") {
          setKeyTarget(null);
        } else if ((event.key === "Enter" || event.key === " ") && keyTarget) {
          event.preventDefault();
          if (!event.repeat) onPass(keyTarget);
          setKeyTarget(null);
        }
      };

  return (
    <motion.div
      // Com a batata, a mesa inteira é o controle de passar: `touch-none` impede que o toque role a página.
      className={`neon-box relative aspect-square w-full max-w-[340px] select-none rounded-full border border-dashed border-[#4a34a8] bg-[#150d33] [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] sm:max-w-[max(340px,min(500px,calc(100dvh_-_300px)))] ${
        onPass ? "cursor-pointer touch-none outline-none focus-visible:ring-2 focus-visible:ring-[#00e5ff]" : ""
      }`}
      role={onPass ? "button" : "group"}
      tabIndex={onPass ? 0 : undefined}
      aria-label={
        onPass
          ? aimMode
            ? "Segure na mesa, mire em um jogador e solte para lançar a bomba. Pelo teclado, use as setas e Enter."
            : "Toque na mesa para passar a batata"
          : "Mesa da Batata Quente"
      }
      {...pointerHandlers}
      // Segurar não pode selecionar texto, abrir o menu do toque longo nem arrastar a mesa como se fosse uma imagem.
      onMouseDown={onPass ? (event) => event.preventDefault() : undefined}
      onContextMenu={onPass ? (event) => event.preventDefault() : undefined}
      onDragStart={(event) => event.preventDefault()}
      onKeyDown={onKeyDown}
      // Estremece a mesa inteira quando alguém explode.
      animate={explodedId && !reduceMotion ? { x: [0, -7, 7, -5, 5, -2, 0] } : { x: 0 }}
      transition={{ duration: 0.45 }}>
      {slots.map(({ player, x, y }) => {
        const holding = player.id === holderId && !explodedId;
        const exploded = player.id === explodedId;
        const aimed = player.id === target;
        const score = scores[player.id] ?? 0;
        return (
          <div
            key={player.id}
            className={`absolute flex w-[88px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5 text-center ${exploded ? "z-10" : ""}`}
            style={{ left: `${x}%`, top: `${y}%` }}>
            <motion.span
              className={`relative flex size-14 items-center justify-center rounded-full border-2 text-3xl sm:size-16 sm:text-4xl ${
                exploded
                  ? "border-[#ef4444] bg-[#3a1216]"
                  : aimed
                    ? "border-[#22d3ee] bg-[#0c2b36]"
                    : holding
                      ? "border-[#ff3ea5] bg-[#3a1030]"
                      : "border-[#6d5fa0] bg-[#1f1830]"
              }`}
              animate={
                exploded && !reduceMotion
                  ? { scale: [1, 1.5, 0.7, 1], rotate: [0, -14, 10, 0] }
                  : { scale: aimed && !reduceMotion ? 1.2 : 1 }
              }
              transition={{ duration: exploded ? 0.6 : 0.15, ease: "easeOut" }}>
              <span className={exploded ? "opacity-60 grayscale" : undefined}>{player.avatar}</span>
              {exploded && !reduceMotion && <Blast />}
            </motion.span>
            <span className="w-full truncate text-[11px] leading-tight text-[#e9e4f5]">
              {player.name}
              {player.id === selfId && <span className="text-[#22d3ee]"> (você)</span>}
            </span>
            <span className={`text-[11px] leading-none ${score < 0 ? "text-[#fca5a5]" : "text-[#a99fc4]"}`}>
              {score} pt{Math.abs(score) === 1 ? "" : "s"}
            </span>
            <span className="sr-only">
              {exploded ? "Explodiu" : holding ? "Está com a batata" : aimed ? "Mirado" : "Aguardando"}
            </span>
          </div>
        );
      })}
      {aimMode && origin && arrowTo && <AimArrow from={origin} to={arrowTo} locked={Boolean(targetSlot)} />}
      <AnimatePresence>
        {bomb && (
          <motion.div
            key="bomb"
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2"
            // Sem `initial`, a bomba já nasce no lugar certo; ao mudar o portador ela desliza até o novo.
            initial={{ ...bomb, scale: 1, opacity: 1 }}
            animate={{ ...bomb, scale: 1, opacity: 1 }}
            exit={{ scale: reduceMotion ? 1 : 1.8, opacity: 0, transition: { duration: 0.15 } }}
            transition={reduceMotion ? { duration: 0 } : { type: "tween", duration: 0.5, ease: [0.4, 0, 0.2, 1] }}>
            <PixelBomb animated={!reduceMotion} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
