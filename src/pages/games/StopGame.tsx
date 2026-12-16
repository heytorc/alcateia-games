import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, Hand, LogIn, Play, Plus, RotateCcw, SkipForward, Trophy, X } from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { z } from "zod";
import { celebrate, GameActions, GameDialogFooter, GameHeader, NumberStepper, Shell } from "@/components";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { playDrawSound, playSuccessHorn, playTickSound, playTimerEndSound } from "@/lib/audio";
import { supabase } from "@/lib/realtime";
import {
  addScores,
  answerKey,
  answerStatus,
  drawLetter,
  normalize,
  roundScores,
  STOP_LETTERS,
  startsWithLetter,
  toggleVote,
  type Answers,
  type AnswerStatus,
  type InvalidVotes,
} from "@/lib/stop-rules";
import { createRoomPin, tabClientId } from "@/lib/utils";
import { createRoomSync, syncStorageKey, type RoomSync } from "@/lib/room-sync";
import { useRoomWake } from "@/hooks/useRoomWake";
import { GameIcon } from "@/components/games/GameIcon";
import { RoomDirectory } from "@/components/games/RoomDirectory";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useGameStore } from "@/lib/store";
import { JoinRoomDialog } from "@/components/games/JoinRoomDialog";
import { roomDescriptionClass, roomHeadingClass, roomPageClass } from "@/components/games/room-styles";
import { isHostRoom, setHostRoom, useRestoreRoom } from "@/hooks/useRestoreRoom";
import { ErrorPage } from "@/components/ErrorPage";
import { useOnline } from "@/hooks/useOnline";
import { GameButton } from "@/components/games/GameButton";
import { LedSign } from "@/components/games/LedSign";
import { BottomSheet } from "@/components/BottomSheet";
import { PartialPodium, podiumOrder, type PodiumPlayer } from "@/components/games/PartialPodium";
import type { PlayerListItem } from "@/components/games/PlayerList";
import { WolfFieldLobby } from "@/components/games/WolfFieldLobby";
import {
  defaultStopCategories,
  STOP_CATEGORY_MAX_LENGTH,
  STOP_MAX_CATEGORIES,
  STOP_MIN_CATEGORIES,
  stopCategories,
} from "@/constants/stop-categories";

type Person = { name: string; avatar: string };
type RoomConfig = { roundCount: number; seconds: number; points: number; categories: string[] };
type RoundStartPayload = RoomConfig & { round: number; letter: string; totals: Record<string, number>; startedAt: number };
type StopPayload = { round: number; by: string | null };
type AnswersPayload = { round: number; playerId: string; answers: string[] };
type ReviewPayload = { round: number; answers: Answers };
type VotePayload = { round: number; voterId: string; key: string; invalid: boolean };
/** Categoria em discussão na revisão (o anfitrião avança uma por vez). */
type ReviewStepPayload = { round: number; step: number };
type ScorePayload = { round: number; scores: Record<string, number>; totals: Record<string, number> };
/** `write`: sorteio da letra e escrita; `collect`: tela da placa STOP, juntando respostas; `review`: votação por categoria; `score`: placar. */
type Phase = "lobby" | "write" | "collect" | "review" | "score";
/** `id`: horário do anfitrião ao sortear (identifica a rodada entre partidas); `startedAt`: início no relógio local. */
type Round = RoundStartPayload & { id: number; phase: Phase; stoppedBy: string | null | undefined };

/** Roleta da letra. */
const ROULETTE_MS = 2500;
/** Letra em destaque com a contagem 3, 2, 1. */
const COUNTDOWN_MS = 3000;
/** Tudo antes de liberar a escrita (todos esperam o mesmo tempo). */
const DRAW_MS = ROULETTE_MS + COUNTDOWN_MS;
/** Folga do anfitrião depois do fim do tempo, para a última tecla de todos chegar. */
const STOP_GRACE_MS = 600;
/**
 * Quanto a tela da placa STOP fica aberta antes de o anfitrião abrir a revisão sozinho. Também é a espera
 * máxima pelas respostas de quem sumiu; o anfitrião pode seguir antes, quando todos já responderam.
 */
const STOP_SCREEN_MS = 5000;

const configSchema = z.object({
  roundCount: z.coerce.number().int().min(1, "Informe de 1 a 20 rodadas.").max(STOP_LETTERS.length, "Informe de 1 a 20 rodadas."),
  seconds: z.coerce.number().int().min(30, "Informe de 30 a 300 segundos.").max(300, "Informe de 30 a 300 segundos."),
  points: z.coerce.number().int().min(1, "Informe de 1 a 100 pontos.").max(100, "Informe de 1 a 100 pontos."),
  categories: z
    .array(z.string().trim().min(1).max(STOP_CATEGORY_MAX_LENGTH))
    .min(STOP_MIN_CATEGORIES, `Escolha de ${STOP_MIN_CATEGORIES} a ${STOP_MAX_CATEGORIES} categorias.`)
    .max(STOP_MAX_CATEGORIES, `Escolha de ${STOP_MIN_CATEGORIES} a ${STOP_MAX_CATEGORIES} categorias.`),
});
type ConfigErrors = Partial<Record<keyof RoomConfig, string>>;

const draftKey = (room: string, roundId: number) => `alcateia-stop-draft-${room}-${roundId}`;
const readDraft = (room: string, roundId: number, size: number): string[] => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey(room, roundId)) ?? "[]");
    return Array.from({ length: size }, (_, index) => (typeof saved[index] === "string" ? saved[index] : ""));
  } catch {
    return Array(size).fill("");
  }
};

const formatClock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
const formatPoints = (points: number) => `${points} ${points === 1 ? "pt" : "pts"}`;
/** União sem repetir (comparando sem acento/maiúsculas), mantendo a primeira grafia. */
const uniqueCategories = (list: string[]) =>
  list.filter((item, index) => list.findIndex((other) => normalize(other) === normalize(item)) === index);

/** Roleta da letra e, depois, a letra em destaque com a contagem regressiva até liberar a escrita. */
function LetterStage({ letter, elapsed }: { letter: string; elapsed: number }) {
  const reduceMotion = useReducedMotion();
  const spinning = elapsed < ROULETTE_MS;
  const countdown = Math.max(1, Math.ceil((DRAW_MS - elapsed) / 1000));
  const [shown, setShown] = useState(letter);
  useEffect(() => {
    if (!spinning || reduceMotion) {
      setShown(letter);
      return;
    }
    const interval = setInterval(() => setShown(STOP_LETTERS[Math.floor(Math.random() * STOP_LETTERS.length)]), 90);
    return () => clearInterval(interval);
  }, [spinning, letter, reduceMotion]);
  useEffect(() => {
    if (!spinning) playTickSound(useGameStore.getState().soundEnabled);
  }, [spinning, countdown]);
  const value = spinning && reduceMotion ? "?" : shown;
  return (
    <div className="flex flex-col items-center gap-6">
      <p className="text-xs tracking-[.2em] text-[#9b97b2] uppercase" aria-live="polite">
        {spinning ? "Sorteando a letra…" : `Letra sorteada: ${letter}`}
      </p>
      <motion.div
        aria-hidden="true"
        animate={spinning || reduceMotion ? { scale: 1 } : { scale: [1, 1.18, 1] }}
        transition={{ duration: 0.45 }}
        className={`neon-box grid place-items-center rounded-md [--neon-c:#e0243c] ${
          spinning ? "size-[150px] bg-[#2a0a14]" : "size-[210px] bg-[#e0243c]/25 shadow-[0_0_60px_#e0243c]"
        }`}>
        <span
          className={`font-game-pixel leading-none text-white ${
            spinning ? "text-[96px] [text-shadow:0_0_12px_#e0243c,0_0_40px_#e0243c]" : "text-[150px] [text-shadow:0_0_16px_#ff5a6e,0_0_60px_#e0243c]"
          }`}>
          {value}
        </span>
      </motion.div>
      {!spinning && (
        <div className="flex flex-col items-center gap-1" aria-live="assertive">
          <span className="text-sm text-[#c9c4dd]">Começa em</span>
          <motion.span
            key={countdown}
            initial={reduceMotion ? false : { scale: 1.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3 }}
            className="font-game-pixel text-6xl leading-none text-[#ffe14a] [text-shadow:0_0_14px_#ffe14a]">
            {countdown}
          </motion.span>
        </div>
      )}
    </div>
  );
}

/** Tela cheia com a placa STOP para todos, entre o fim da escrita e a revisão das respostas. */
function StopOverlay({
  stopper,
  isHost,
  canContinue,
  onContinue,
}: {
  stopper: Person | null;
  isHost: boolean;
  canContinue: boolean;
  onContinue: () => void;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="stop-overlay-title"
      aria-describedby="stop-overlay-reason"
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-6 bg-[#0a0618]/95 p-6 text-center backdrop-blur-sm">
      <motion.div
        initial={reduceMotion ? false : { scale: 0.3, rotate: -14, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 14 }}
        className="drop-shadow-[0_0_40px_#e0243c]">
        <GameIcon id="stop" size={260} className="max-w-[70vw] h-auto" />
      </motion.div>
      <h2 id="stop-overlay-title" className="font-game-pixel text-[clamp(40px,12vw,72px)] leading-none text-white [text-shadow:0_0_14px_#e0243c,0_0_40px_#e0243c]">
        STOP!
      </h2>
      <p id="stop-overlay-reason" className="font-game-pixel text-base text-[#ffd0d0]">
        {stopper ? `${stopper.avatar} ${stopper.name} parou a rodada` : "Tempo esgotado!"}
      </p>
      {!reduceMotion && (
        <div aria-hidden="true" className="h-1 w-[min(320px,80vw)] overflow-hidden rounded-full bg-white/10">
          <motion.div
            className="h-full bg-[#e0243c]"
            initial={{ width: "0%" }}
            animate={{ width: "100%" }}
            transition={{ duration: STOP_SCREEN_MS / 1000, ease: "linear" }}
          />
        </div>
      )}
      {isHost ? (
        <GameActions>
          <GameButton variant="game" autoFocus disabled={!canContinue} onClick={onContinue}>
            <SkipForward /> {canContinue ? "Continuar" : "Esperando respostas…"}
          </GameButton>
        </GameActions>
      ) : (
        <p className="text-sm text-[#c9c4dd]">As respostas aparecem em instantes.</p>
      )}
    </div>
  );
}

const statusText = (status: AnswerStatus, letter: string) => {
  switch (status.kind) {
    case "empty":
      return "vazia";
    case "wrong-letter":
      return `não é ${letter}`;
    case "invalid":
      return `anulada ${status.votes}/${status.threshold}`;
    default:
      return status.votes > 0 ? `${status.votes}/${status.threshold} votos` : "vale";
  }
};

export function StopGame() {
  const navigate = useNavigate();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const online = useOnline();
  const { profile, setLastRoom } = useGameStore();
  const [room, setRoom] = useState("");
  const [joined, setJoined] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [roomClosed, setRoomClosed] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Configuração (o anfitrião edita; os demais recebem por `update-config`).
  const [config, setConfig] = useState<RoomConfig>({ roundCount: 5, seconds: 90, points: 1, categories: defaultStopCategories });
  const [roundCountInput, setRoundCountInput] = useState("5");
  const [secondsInput, setSecondsInput] = useState("90");
  const [pointsInput, setPointsInput] = useState("1");
  const [selected, setSelected] = useState<string[]>(defaultStopCategories);
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [newCategory, setNewCategory] = useState("");
  const [configErrors, setConfigErrors] = useState<ConfigErrors>({});
  // Partida.
  const [players, setPlayers] = useState<Record<string, Person>>({});
  /** Todos que já passaram pela sala: quem sai continua no placar. */
  const [known, setKnown] = useState<Record<string, Person>>({});
  const [game, setGame] = useState<Round | null>(null);
  const [myAnswers, setMyAnswers] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Answers>({});
  const [votes, setVotes] = useState<InvalidVotes>({});
  const [reviewStep, setReviewStep] = useState(0);
  const [roundGain, setRoundGain] = useState<Record<string, number>>({});
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [finished, setFinished] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const playerId = useRef(tabClientId());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const syncRef = useRef<RoomSync | null>(null);
  /** Estado lido pelos handlers do canal (fecham sobre o primeiro render). */
  const gameRef = useRef<Round | null>(null);
  const myAnswersRef = useRef<string[]>([]);
  const answersRef = useRef<Answers>({});
  const usedLetters = useRef<string[]>([]);
  const settingsSnapshot = useRef<RoomConfig | null>(null);
  /** Config da sala recém-criada: o anfitrião a anuncia ao entrar no canal, para quem chegar ver as regras certas. */
  const announceConfig = useRef<RoomConfig | null>(null);
  myAnswersRef.current = myAnswers;
  answersRef.current = answers;

  useRestoreRoom("stop", (restoredPin) => {
    setRoom(restoredPin);
    setJoined(true);
    setIsHost(isHostRoom("stop", restoredPin));
  });

  const roster: PlayerListItem[] = Object.entries(players).map(([id, player]) => ({
    id,
    ...player,
    tag: id === playerId.current ? (isHost ? "HOST" : "VOCÊ") : undefined,
  }));
  const people = useMemo(() => ({ ...known, ...players }), [known, players]);
  const presentIds = Object.keys(players);
  const pool = uniqueCategories([...stopCategories, ...customCategories]);

  const podiumPlayers = useMemo<PodiumPlayer[]>(
    () =>
      [...new Set([...Object.keys(totals), ...Object.keys(players)])].map((id) => ({
        id,
        name: people[id]?.name ?? "Jogador que saiu",
        avatar: people[id]?.avatar ?? "🐺",
        excessMs: totals[id] ?? 0,
      })),
    [totals, players, people],
  );
  const previousOrder = useMemo(
    () => podiumOrder(podiumPlayers.map((player) => ({ ...player, excessMs: game?.totals[player.id] ?? 0 })), true),
    [podiumPlayers, game],
  );

  useEffect(() => {
    if (!finished) return;
    celebrate();
    playSuccessHorn(useGameStore.getState().soundEnabled);
  }, [finished]);

  const updateGame = (next: Round | null) => {
    gameRef.current = next;
    setGame(next);
  };

  const applyConfig = (next: RoomConfig) => {
    setConfig(next);
    setRoundCountInput(String(next.roundCount));
    setSecondsInput(String(next.seconds));
    setPointsInput(String(next.points));
    setSelected(next.categories);
    setCustomCategories((current) =>
      uniqueCategories([...current, ...next.categories.filter((category) => !stopCategories.includes(category))]),
    );
    setConfigErrors({});
  };

  const sendAnswers = (round: number) => {
    const current = gameRef.current;
    if (!current || current.round !== round || current.phase !== "collect") return;
    const payload: AnswersPayload = { round, playerId: playerId.current, answers: myAnswersRef.current.map((answer) => answer.trim()) };
    setAnswers((previous) => ({ ...previous, [payload.playerId]: payload.answers }));
    void syncRef.current?.send("answers", payload);
    try {
      sessionStorage.removeItem(draftKey(room, current.id));
    } catch {
      /* nada a limpar */
    }
  };

  const applyRoundStart = (payload: RoundStartPayload, replay: boolean) => {
    const { round, letter, totals: startTotals, ...rest } = payload;
    applyConfig({ roundCount: rest.roundCount, seconds: rest.seconds, points: rest.points, categories: rest.categories });
    // Ao vivo, conta a partir de agora; num replay, do horário do anfitrião (pode haver diferença de relógio).
    const startedAt = replay ? payload.startedAt : Date.now();
    updateGame({ ...payload, id: payload.startedAt, startedAt, phase: "write", stoppedBy: undefined });
    usedLetters.current = round === 1 ? [letter] : [...new Set([...usedLetters.current, letter])];
    setMyAnswers(readDraft(room, payload.startedAt, payload.categories.length));
    setAnswers({});
    setVotes({});
    setReviewStep(0);
    setRoundGain({});
    setTotals(startTotals);
    setFinished(false);
    if (!replay && Date.now() - startedAt < DRAW_MS) playDrawSound(useGameStore.getState().soundEnabled);
  };

  const applyStop = (payload: StopPayload, replay: boolean) => {
    const current = gameRef.current;
    if (!current || current.round !== payload.round || current.phase !== "write") return;
    updateGame({ ...current, phase: "collect", stoppedBy: payload.by });
    if (!replay) playTimerEndSound(useGameStore.getState().soundEnabled);
    // Depois do replay inteiro: se a revisão já abriu, não há mais o que enviar.
    setTimeout(() => sendAnswers(payload.round), 0);
  };

  const applyAnswers = (payload: AnswersPayload) => {
    const current = gameRef.current;
    if (!current || current.round !== payload.round || current.phase === "review" || current.phase === "score") return;
    setAnswers((previous) => ({ ...previous, [payload.playerId]: payload.answers }));
  };

  const applyReview = (payload: ReviewPayload) => {
    const current = gameRef.current;
    if (!current || current.round !== payload.round) return;
    updateGame({ ...current, phase: "review" });
    setAnswers(payload.answers);
    setReviewStep(0);
  };

  const applyReviewStep = (payload: ReviewStepPayload) => {
    if (gameRef.current?.round === payload.round) setReviewStep(payload.step);
  };

  const applyVote = (payload: VotePayload) => {
    if (gameRef.current?.round !== payload.round) return;
    setVotes((current) => toggleVote(current, payload.key, payload.voterId, payload.invalid));
  };

  const applyScore = (payload: ScorePayload) => {
    const current = gameRef.current;
    if (!current || current.round !== payload.round) return;
    updateGame({ ...current, phase: "score" });
    setRoundGain(payload.scores);
    setTotals(payload.totals);
  };

  const applyLobbyReset = () => {
    usedLetters.current = [];
    updateGame(null);
    setAnswers({});
    setVotes({});
    setRoundGain({});
    setTotals({});
    setFinished(false);
    setLastRoom(room, "stop");
  };

  const sharedRef = useRef({ isHost, config });
  sharedRef.current = { isHost, config };

  const reconnectKey = useRoomWake(channelRef, joined, () => void syncRef.current?.request());

  useEffect(() => {
    const client = supabase;
    if (!joined || !client || !room) return;
    const channel = client.channel(`stop:${room}`, { config: { presence: { key: playerId.current } } });
    const sync = createRoomSync({
      channel,
      selfId: playerId.current,
      isHost: () => sharedRef.current.isHost,
      storageKey: syncStorageKey("stop", room),
      resetEvents: ["round-start", "back-to-lobby"],
      handlers: {
        "update-config": (payload: RoomConfig) => applyConfig(payload),
        "round-start": (payload: RoundStartPayload, { replay }) => applyRoundStart(payload, replay),
        stop: (payload: StopPayload, { replay }) => applyStop(payload, replay),
        answers: (payload: AnswersPayload) => applyAnswers(payload),
        review: (payload: ReviewPayload) => applyReview(payload),
        "invalid-vote": (payload: VotePayload) => applyVote(payload),
        "review-step": (payload: ReviewStepPayload) => applyReviewStep(payload),
        "round-score": (payload: ScorePayload) => applyScore(payload),
        "back-to-lobby": applyLobbyReset,
        "game-finished": () => setFinished(true),
      },
    });
    syncRef.current = sync;
    const syncLobby = () => {
      const presence = channel.presenceState<Person>();
      const current = Object.fromEntries(
        Object.entries(presence).map(([id, entries]) => [id, { name: entries[0]?.name ?? "Jogador", avatar: entries[0]?.avatar ?? "🐺" }]),
      );
      setPlayers(current);
      setKnown((previous) => ({ ...previous, ...current }));
    };
    channel
      .on("presence", { event: "sync" }, syncLobby)
      .on("presence", { event: "join" }, syncLobby)
      .on("presence", { event: "leave" }, syncLobby);
    sync.attach();
    channel
      .on("broadcast", { event: "room-closed" }, () => {
        sync.clear();
        updateGame(null);
        setJoined(false);
        setRoomClosed(true);
        setLastRoom(null, null);
        void client.removeChannel(channel);
      })
      .subscribe(async (status) => {
        if (status !== "SUBSCRIBED") return;
        await channel.track({ name: profile.name.trim(), avatar: profile.avatar, pin: room });
        setLastRoom(room, "stop");
        syncLobby();
        // Reconectou ou recarregou: o anfitrião retoma a partida salva; os demais pedem a atual a ele.
        if (sharedRef.current.isHost) {
          sync.restore();
          if (announceConfig.current) void sync.send("update-config", announceConfig.current);
          announceConfig.current = null;
        } else void sync.request();
      });
    channelRef.current = channel;
    return () => {
      void client.removeChannel(channel);
    };
  }, [joined, profile.avatar, profile.name, room, reconnectKey]);

  // Rascunho da rodada: sobrevive a um reload no meio da escrita.
  useEffect(() => {
    if (!game || game.phase !== "write") return;
    try {
      sessionStorage.setItem(draftKey(room, game.id), JSON.stringify(myAnswers));
    } catch {
      /* sem armazenamento: só perde o rascunho */
    }
  }, [myAnswers, game, room]);

  // Relógio da escrita. O anfitrião dá o STOP quando o tempo acaba.
  const writeKey = game?.phase === "write" ? `${game.round}:${game.startedAt}` : null;
  useEffect(() => {
    if (!writeKey) return;
    const tick = () => {
      const current = gameRef.current;
      if (!current) return;
      const time = Date.now();
      setNow(time);
      const left = current.startedAt + DRAW_MS + current.seconds * 1000 - time;
      const secondsLeft = Math.ceil(left / 1000);
      if (left > 0 && secondsLeft <= 5 && time > current.startedAt + DRAW_MS) playTickSound(useGameStore.getState().soundEnabled);
      if (sharedRef.current.isHost && left <= -STOP_GRACE_MS) void sendStop(null);
    };
    tick();
    const fast = setInterval(() => setNow(Date.now()), 250);
    const slow = setInterval(tick, 1000);
    return () => {
      clearInterval(fast);
      clearInterval(slow);
    };
    // `sendStop` lê o estado pelas refs
  }, [writeKey]);

  // Tela da placa STOP: o anfitrião abre a revisão sozinho depois de alguns segundos (ou antes, pelo botão,
  // quando todos os presentes já responderam). Quem não respondeu até lá fica com as respostas vazias.
  const collectRound = game?.phase === "collect" ? game.round : null;
  const allAnswered = presentIds.length > 0 && presentIds.every((id) => answers[id]);
  useEffect(() => {
    if (!isHost || collectRound === null) return;
    const timer = setTimeout(() => void openReview(), STOP_SCREEN_MS);
    return () => clearTimeout(timer);
    // `openReview` lê as respostas pela ref
  }, [isHost, collectRound]);

  const sendStop = async (by: string | null) => {
    const current = gameRef.current;
    if (!current || current.phase !== "write") return;
    const payload: StopPayload = { round: current.round, by };
    applyStop(payload, false);
    await syncRef.current?.send("stop", payload);
  };

  const openReview = async () => {
    const current = gameRef.current;
    if (!current || current.phase !== "collect") return;
    const payload: ReviewPayload = { round: current.round, answers: answersRef.current };
    applyReview(payload);
    await syncRef.current?.send("review", payload);
  };

  const vote = async (authorId: string, index: number) => {
    const current = gameRef.current;
    if (!current || current.phase !== "review" || authorId === playerId.current) return;
    const key = answerKey(authorId, index);
    const payload: VotePayload = { round: current.round, voterId: playerId.current, key, invalid: !votes[key]?.includes(playerId.current) };
    applyVote(payload);
    if ("vibrate" in navigator) navigator.vibrate(30);
    await syncRef.current?.send("invalid-vote", payload);
  };

  const goToStep = async (step: number) => {
    const current = gameRef.current;
    if (!current || current.phase !== "review") return;
    const payload: ReviewStepPayload = { round: current.round, step: Math.max(0, Math.min(current.categories.length - 1, step)) };
    applyReviewStep(payload);
    await syncRef.current?.send("review-step", payload);
  };

  const confirmScores = async () => {
    const current = gameRef.current;
    if (!current || current.phase !== "review") return;
    const scores = roundScores(answers, votes, current.letter, presentIds, current.points);
    const payload: ScorePayload = { round: current.round, scores, totals: addScores(current.totals, scores) };
    applyScore(payload);
    await syncRef.current?.send("round-score", payload);
  };

  const startRound = async (nextRound: number) => {
    if (nextRound === 1) usedLetters.current = [];
    const payload: RoundStartPayload = {
      ...config,
      round: nextRound,
      letter: drawLetter(usedLetters.current),
      totals: nextRound === 1 ? {} : totals,
      startedAt: Date.now(),
    };
    applyRoundStart(payload, false);
    await syncRef.current?.send("round-start", payload);
  };

  const finishGame = async () => {
    setFinished(true);
    setLastRoom(null, null);
    await syncRef.current?.send("game-finished");
  };

  const backToLobby = async () => {
    applyLobbyReset();
    await syncRef.current?.send("back-to-lobby");
  };

  // Configuração da sala.
  const validateConfig = (): RoomConfig | null => {
    const parsed = configSchema.safeParse({
      roundCount: roundCountInput,
      seconds: secondsInput,
      points: pointsInput,
      categories: pool.filter((category) => selected.includes(category)),
    });
    if (!parsed.success) {
      const errors = parsed.error.flatten().fieldErrors;
      setConfigErrors({
        roundCount: errors.roundCount?.[0],
        seconds: errors.seconds?.[0],
        points: errors.points?.[0],
        categories: errors.categories?.[0],
      });
      return null;
    }
    setConfigErrors({});
    return parsed.data;
  };

  const toggleCategory = (category: string) =>
    setSelected((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : current.length >= STOP_MAX_CATEGORIES
          ? current
          : [...current, category],
    );

  const addCategory = () => {
    const text = newCategory.trim().slice(0, STOP_CATEGORY_MAX_LENGTH);
    if (!text) return;
    const existing = pool.find((category) => normalize(category) === normalize(text));
    if (!existing) setCustomCategories((current) => [...current, text]);
    const name = existing ?? text;
    setSelected((current) => (current.includes(name) || current.length >= STOP_MAX_CATEGORIES ? current : [...current, name]));
    setNewCategory("");
  };

  const removeCategory = (category: string) => {
    setCustomCategories((current) => current.filter((item) => item !== category));
    setSelected((current) => current.filter((item) => item !== category));
  };

  const createRoom = () => {
    if (!profile.name.trim()) return;
    const next = validateConfig();
    if (!next) return;
    applyConfig(next);
    announceConfig.current = next;
    setCreateDialogOpen(false);
    const newPin = createRoomPin();
    setRoom(newPin);
    setRoomClosed(false);
    setIsHost(true);
    setHostRoom("stop", newPin, true);
    setJoined(true);
    setFinished(false);
    navigate(`?pin=${newPin}`);
  };

  const openSettings = () => {
    settingsSnapshot.current = sharedRef.current.config;
    setSettingsOpen(true);
  };

  const closeSettings = () => {
    if (settingsSnapshot.current) applyConfig(settingsSnapshot.current);
    setSettingsOpen(false);
  };

  const saveSettings = async () => {
    const next = validateConfig();
    if (!next) return;
    applyConfig(next);
    setSettingsOpen(false);
    await syncRef.current?.send("update-config", next);
  };

  const joinListedRoom = (listedRoom: string) => {
    if (!profile.name.trim()) return;
    setRoom(listedRoom);
    setIsHost(false);
    setJoined(true);
  };

  const joinRoom = () => {
    if (!profile.name.trim() || !room.trim()) return;
    setRoomClosed(false);
    setIsHost(false);
    setJoined(true);
    setFinished(false);
    navigate(`?pin=${room}`);
  };

  const resetRoomState = () => {
    usedLetters.current = [];
    updateGame(null);
    setJoined(false);
    setLastRoom(null, null);
    setFinished(false);
    setAnswers({});
    setVotes({});
    setTotals({});
    navigate({ search: "" }, { replace: true });
  };

  const closeRoom = async () => {
    const channel = channelRef.current;
    if (channel) await channel.send({ type: "broadcast", event: "room-closed", payload: {} });
    if (channel && supabase) await supabase.removeChannel(channel);
    syncRef.current?.clear();
    setHostRoom("stop", room, false);
    resetRoomState();
  };

  const leaveRoom = async () => {
    const channel = channelRef.current;
    if (channel && supabase) await supabase.removeChannel(channel);
    resetRoomState();
  };

  const leaveConfig = { host: isHost, onConfirm: isHost ? closeRoom : leaveRoom };

  const fieldError = (id: string, message?: string) =>
    message && (
      <small className="mt-1.5 block text-xs font-bold text-[#ff8fab]" id={id}>
        {message}
      </small>
    );

  const stepper = (label: string, id: keyof RoomConfig, value: string, onChange: (value: string) => void, min: number, max: number, step = 1) => (
    <div className="w-full">
      <Label className="justify-between text-base font-bold text-[#c2b9d1]">
        {label}
        <NumberStepper
          ariaLabel={label}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={onChange}
          onBlur={validateConfig}
          ariaInvalid={Boolean(configErrors[id])}
          ariaDescribedBy={`stop-${id}-error`}
        />
      </Label>
      {fieldError(`stop-${id}-error`, configErrors[id])}
    </div>
  );

  const configForm = (
    <div className="mb-4 flex flex-col gap-y-4">
      {stepper("Rodadas", "roundCount", roundCountInput, setRoundCountInput, 1, STOP_LETTERS.length)}
      {stepper("Tempo (segundos)", "seconds", secondsInput, setSecondsInput, 30, 300, 15)}
      {stepper("Pontos por resposta", "points", pointsInput, setPointsInput, 1, 100)}
      <fieldset className="flex flex-col gap-3" aria-describedby="stop-categories-error">
        <legend className="mb-3 text-base font-bold text-[#c2b9d1]">
          Categorias ({selected.length}/{STOP_MAX_CATEGORIES}, mín. {STOP_MIN_CATEGORIES})
        </legend>
        <div className="flex flex-wrap gap-2">
          {pool.map((category) => {
            const active = selected.includes(category);
            const custom = !stopCategories.includes(category);
            return (
              <span key={category} className="inline-flex items-center gap-1">
                <GameButton
                  size="sm"
                  variant={active ? "game" : "special"}
                  aria-pressed={active}
                  disabled={!active && selected.length >= STOP_MAX_CATEGORIES}
                  onClick={() => toggleCategory(category)}>
                  {active && <Check />} {category}
                </GameButton>
                {custom && (
                  <button
                    type="button"
                    aria-label={`Remover a categoria ${category}`}
                    className="grid size-7 place-items-center rounded-full text-[#bcb5cf] hover:bg-white/10 hover:text-white"
                    onClick={() => removeCategory(category)}>
                    <X size={14} />
                  </button>
                )}
              </span>
            );
          })}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            addCategory();
          }}>
          <Input
            aria-label="Nova categoria"
            placeholder="Nova categoria…"
            maxLength={STOP_CATEGORY_MAX_LENGTH}
            value={newCategory}
            onChange={(event) => setNewCategory(event.target.value)}
            className="h-10 border-[#4a34a8] bg-[#150d33] text-base"
          />
          <GameButton type="submit" size="sm" variant="info" disabled={!newCategory.trim()}>
            <Plus /> Adicionar
          </GameButton>
        </form>
        {fieldError("stop-categories-error", configErrors.categories)}
      </fieldset>
    </div>
  );

  const configSheet = (open: boolean, onClose: () => void, title: string, description: string, confirmLabel: string, onConfirm: () => void) => (
    <BottomSheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={title}
      description={description}
      footer={
        <GameDialogFooter>
          <GameButton variant="special" onClick={onClose}>
            Cancelar
          </GameButton>
          <GameButton variant="game" onClick={onConfirm}>
            {confirmLabel}
          </GameButton>
        </GameDialogFooter>
      }>
      {configForm}
    </BottomSheet>
  );

  if (!online && !joined) return <ErrorPage kind="offline" />;
  if (!supabase) return <ErrorPage kind="multiplayer" />;
  if (roomClosed)
    return (
      <ErrorPage
        kind="sala"
        pin={room}
        actions={[
          { label: "Encontrar outra sala", variant: "game", onClick: () => setRoomClosed(false) },
          { label: "Sair", variant: "special", to: "/" },
        ]}>
        O anfitrião encerrou a sala e todos os participantes foram desconectados.
      </ErrorPage>
    );

  if (!joined)
    return (
      <Shell>
        <main className="w-full px-5 md:px-10">
          <GameHeader
            title="Stop"
            actions={
              !isDesktop && (
                <RoomDirectory
                  variant="drawer"
                  game="stop"
                  isHosting={false}
                  hostName=""
                  hostAvatar=""
                  pin=""
                  disabled={!profile.name.trim()}
                  onJoin={joinListedRoom}
                />
              )
            }
          />
          <section className="grid w-full items-start gap-8 py-10 md:grid-cols-2 md:gap-12 md:py-16">
            <div className="flex flex-col items-center gap-5 text-center md:items-start md:text-left">
              <GameIcon id="stop" size={57} />
              <h2 className={roomHeadingClass}>Uma letra, várias categorias</h2>
              <p className={roomDescriptionClass}>
                A cada rodada sai uma letra e todo mundo escreve uma palavra com ela em cada categoria. Quem preencher tudo
                pode gritar STOP! No fim, a alcateia vota para anular as respostas que não valem.
              </p>
              {!profile.name && (
                <p className="text-sm text-[#ffd0d0]">Defina seu nome pelo perfil na barra superior antes de entrar em uma sala.</p>
              )}
              <GameActions className="md:mx-0 md:justify-start">
                <GameButton variant="game" onClick={() => setCreateDialogOpen(true)}>
                  <Plus /> Criar sala
                </GameButton>
                <GameButton variant="info" onClick={() => setJoinDialogOpen(true)}>
                  <LogIn /> Entrar na sala
                </GameButton>
              </GameActions>
            </div>
            {isDesktop && (
              <RoomDirectory
                game="stop"
                isHosting={false}
                hostName=""
                hostAvatar=""
                pin=""
                disabled={!profile.name.trim()}
                onJoin={joinListedRoom}
              />
            )}
          </section>
          {configSheet(
            createDialogOpen,
            () => setCreateDialogOpen(false),
            "Criar sala",
            "Defina as regras da partida antes de chamar a alcateia.",
            "Criar sala",
            createRoom,
          )}
          <JoinRoomDialog open={joinDialogOpen} onOpenChange={setJoinDialogOpen} pin={room} onPinChange={setRoom} onConfirm={joinRoom} />
        </main>
      </Shell>
    );

  const header = (withSettings = false) => (
    <GameHeader
      title="Stop"
      room={{ pin: room, players: roster }}
      onSettings={withSettings && isHost ? openSettings : undefined}
      leave={leaveConfig}
    />
  );

  if (finished)
    return (
      <Shell>
        <main className={roomPageClass}>
          {header()}
          <section className="mx-auto my-[35px] flex w-full max-w-[600px] flex-col items-center gap-6 text-center">
            <Trophy className="text-[#fdcb6e]" size={48} />
            <Badge variant="outline">RESULTADO FINAL</Badge>
            <h2 className="font-heading text-[30px] font-bold">Quem mais pontuou</h2>
            <PartialPodium players={podiumPlayers} previousOrder={null} selfId={playerId.current} higherIsBetter format={formatPoints} />
            {isHost && (
              <GameActions>
                <GameButton variant="game" onClick={backToLobby}>
                  <RotateCcw /> Jogar novamente
                </GameButton>
              </GameActions>
            )}
          </section>
        </main>
      </Shell>
    );

  if (!game)
    return (
      <Shell>
        <main className={roomPageClass}>
          {header(true)}
          <div className="my-10 flex w-full flex-col items-center gap-6 text-center">
            <h2 className={roomHeadingClass}>Alcateia reunida</h2>
            <WolfFieldLobby players={roster} room={room} />
            <dl aria-label="Configurações da sala" className="grid w-full max-w-[420px] grid-cols-4 gap-2">
              {[
                ["Rodadas", config.roundCount],
                ["Tempo", `${config.seconds}s`],
                ["Pontos", config.points],
                ["Categ.", config.categories.length],
              ].map(([label, value]) => (
                <div key={label} className="rounded-md border border-[#4a34a8] bg-[#150d33] p-2.5">
                  <dt className="text-[10px] tracking-[.12em] text-[#9b97b2] uppercase">{label}</dt>
                  <dd className="mt-1 font-game-pixel text-sm text-white">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="max-w-[420px] text-sm text-[#c9c4dd]">{config.categories.join(" · ")}</p>
            {isHost ? (
              <GameActions>
                <GameButton variant="game" disabled={presentIds.length < 2} onClick={() => startRound(1)}>
                  <Play /> Iniciar
                </GameButton>
              </GameActions>
            ) : (
              <p className={roomDescriptionClass}>Aguarde o anfitrião iniciar o jogo.</p>
            )}
            {isHost && presentIds.length < 2 && <small className="text-xs text-[#bcb5cf]">É preciso pelo menos 2 jogadores na sala.</small>}
            <RoomDirectory
              game="stop"
              isHosting={isHost}
              showList={false}
              hostName={profile.name}
              hostAvatar={profile.avatar}
              pin={room}
              rounds={config.roundCount}
              onJoin={() => undefined}
            />
          </div>
          {configSheet(settingsOpen, closeSettings, "Configurações da sala", "As mudanças valem para todos os jogadores da sala.", "Salvar alterações", saveSettings)}
        </main>
      </Shell>
    );

  const roundLabel = (
    <LedSign className="w-full max-w-[220px] text-center">
      {game.round}/{game.roundCount}
    </LedSign>
  );

  if (game.phase === "write" || game.phase === "collect") {
    const elapsed = now - game.startedAt;
    const drawing = game.phase === "write" && elapsed < DRAW_MS;
    const secondsLeft = Math.max(0, Math.ceil((game.startedAt + DRAW_MS + game.seconds * 1000 - now) / 1000));
    const locked = drawing || game.phase !== "write" || secondsLeft === 0;
    const allFilled = myAnswers.length > 0 && myAnswers.every((answer) => answer.trim());
    return (
      <Shell>
        <main className={roomPageClass}>
          {header()}
          <section className="mx-auto my-[25px] mb-[60px] flex w-full max-w-[760px] flex-col items-center gap-6">
            {drawing ? (
              <>
                {roundLabel}
                <LetterStage letter={game.letter} elapsed={elapsed} />
              </>
            ) : (
              <>
                <div className="grid w-full max-w-[600px] grid-cols-3 items-center gap-2">
                  <LedSign className="text-center">
                    {game.round}/{game.roundCount}
                  </LedSign>
                  <div className="flex flex-col items-center">
                    <span className="text-[10px] tracking-[.12em] text-[#9b97b2] uppercase">Letra</span>
                    <span className="font-game-pixel text-5xl leading-none text-white [text-shadow:0_0_10px_#e0243c,0_0_28px_#e0243c]">
                      {game.letter}
                    </span>
                  </div>
                  <LedSign className="text-center" color={secondsLeft <= 10 ? "#ff3b3b" : "#00cec9"}>
                    {formatClock(secondsLeft)}
                  </LedSign>
                </div>
                <ul aria-label="Categorias" className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                  {game.categories.map((category, index) => {
                    const value = myAnswers[index] ?? "";
                    const filled = Boolean(value.trim());
                    const ok = filled && startsWithLetter(value, game.letter);
                    const inputId = `stop-answer-${index}`;
                    return (
                      <li
                        key={category}
                        className={`flex flex-col gap-2.5 rounded-md border-2 bg-[#150d33] p-4 transition-colors ${
                          ok ? "border-[#3ddc84]/70" : filled ? "border-[#ff8fab]/70" : "border-[#4a34a8]"
                        }`}>
                        <label htmlFor={inputId} className="flex items-center justify-between gap-2">
                          <span className="font-game-pixel text-xs tracking-[.08em] text-[#c2b9d1] uppercase">{category}</span>
                          {ok ? (
                            <Check aria-label="Começa com a letra" size={16} className="shrink-0 text-[#3ddc84]" />
                          ) : (
                            filled && <small className="shrink-0 text-[11px] text-[#ff8fab]">não é {game.letter}</small>
                          )}
                        </label>
                        <Input
                          id={inputId}
                          value={value}
                          disabled={locked}
                          maxLength={40}
                          autoComplete="off"
                          autoCapitalize="words"
                          enterKeyHint={index < game.categories.length - 1 ? "next" : "done"}
                          placeholder={`${game.letter}…`}
                          onKeyDown={(event) => {
                            if (event.key !== "Enter") return;
                            event.preventDefault();
                            document.getElementById(`stop-answer-${index + 1}`)?.focus();
                          }}
                          onChange={(event) =>
                            setMyAnswers((current) => current.map((answer, position) => (position === index ? event.target.value : answer)))
                          }
                          className="h-11 border-[#4a34a8] bg-[#0f0a26] text-base"
                        />
                      </li>
                    );
                  })}
                </ul>
                {game.phase === "write" && (
                  <div className="flex flex-col items-center gap-2">
                    <GameActions>
                      <GameButton variant="game" disabled={locked || !allFilled} onClick={() => sendStop(playerId.current)}>
                        <Hand /> STOP!
                      </GameButton>
                    </GameActions>
                    {!allFilled && <small className="text-xs text-[#bcb5cf]">Preencha todas as categorias para usar o STOP!</small>}
                  </div>
                )}
              </>
            )}
          </section>
          {game.phase === "collect" && (
            <StopOverlay
              stopper={game.stoppedBy ? (people[game.stoppedBy] ?? null) : null}
              isHost={isHost}
              canContinue={allAnswered}
              onContinue={() => void openReview()}
            />
          )}
        </main>
      </Shell>
    );
  }

  if (game.phase === "review") {
    const step = Math.min(reviewStep, game.categories.length - 1);
    const category = game.categories[step];
    const last = step === game.categories.length - 1;
    return (
      <Shell>
        <main className={roomPageClass}>
          {header()}
          <section className="mx-auto my-[25px] mb-[60px] flex w-full max-w-[600px] flex-col items-center gap-6">
            {roundLabel}
            <div className="flex w-full flex-col items-center gap-3 text-center">
              <p className="text-xs tracking-[.12em] text-[#9b97b2] uppercase">
                Letra {game.letter} · Categoria {step + 1} de {game.categories.length}
              </p>
              <ol aria-label="Categorias da revisão" className="flex flex-wrap justify-center gap-1.5">
                {game.categories.map((item, index) => (
                  <li
                    key={item}
                    aria-current={index === step ? "step" : undefined}
                    title={item}
                    className={`h-2 rounded-full transition-all ${index === step ? "w-6 bg-[#e0243c]" : index < step ? "w-2 bg-[#c2b9d1]" : "w-2 bg-[#4a34a8]"}`}
                  />
                ))}
              </ol>
              <motion.h2
                key={category}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                aria-live="polite"
                className="font-game-pixel text-[clamp(22px,6vw,32px)] leading-tight text-white">
                {category}
              </motion.h2>
              <p className="text-sm text-[#c9c4dd]">Discutam e toquem numa resposta para votar que ela não vale. A maioria dos outros jogadores anula.</p>
            </div>
            <ul aria-label={`Respostas de ${category}`} className="flex w-full flex-col gap-2">
              {Object.entries(answers).map(([authorId, list]) => {
                const answer = list[step] ?? "";
                const key = answerKey(authorId, step);
                const status = answerStatus(answer, game.letter, votes[key], presentIds, authorId);
                const mine = authorId === playerId.current;
                const votable = !mine && (status.kind === "valid" || status.kind === "invalid");
                const myVote = votes[key]?.includes(playerId.current) ?? false;
                const dead = status.kind !== "valid";
                const tone =
                  status.kind === "valid"
                    ? status.votes > 0
                      ? "border-[#fdcb6e] text-[#fdcb6e]"
                      : "border-[#4a34a8] text-[#7dffb0]"
                    : "border-[#ff4d6d]/60 text-[#ff8fab]";
                const person = people[authorId];
                const content = (
                  <>
                    <span className="truncate text-left text-sm text-[#e6e2f3]">
                      {person?.avatar ?? "🐺"} {mine ? "Você" : (person?.name ?? "Jogador que saiu")}
                    </span>
                    <strong className={`truncate text-left text-lg ${dead ? "line-through opacity-70" : "text-white"}`}>{answer || "—"}</strong>
                    <small className="text-right text-xs">{mine && !dead ? "sua" : statusText(status, game.letter)}</small>
                  </>
                );
                const rowClass = `grid w-full grid-cols-[minmax(80px,30%)_1fr_auto] items-center gap-2 rounded-md border-2 bg-[#1b1040] px-3 py-3 ${tone}`;
                return (
                  <li key={authorId}>
                    {votable ? (
                      <button
                        type="button"
                        aria-pressed={myVote}
                        aria-label={`${person?.name ?? "Jogador"}: ${answer}. ${myVote ? "Tirar meu voto de anular" : "Votar para anular"}`}
                        className={`${rowClass} cursor-pointer hover:bg-[#241556] ${myVote ? "ring-2 ring-[#ff4d6d]" : ""}`}
                        onClick={() => vote(authorId, step)}>
                        {content}
                      </button>
                    ) : (
                      <div className={rowClass}>{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
            {isHost ? (
              <GameActions>
                {last ? (
                  <GameButton variant="game" onClick={confirmScores}>
                    <Check /> Confirmar pontos
                  </GameButton>
                ) : (
                  <GameButton variant="game" onClick={() => goToStep(step + 1)}>
                    <SkipForward /> Próxima categoria
                  </GameButton>
                )}
                {step > 0 && (
                  <GameButton variant="special" onClick={() => goToStep(step - 1)}>
                    <ChevronLeft /> Categoria anterior
                  </GameButton>
                )}
              </GameActions>
            ) : (
              <p className={roomDescriptionClass}>O anfitrião avança quando a discussão acabar.</p>
            )}
          </section>
        </main>
      </Shell>
    );
  }

  const myGain = roundGain[playerId.current];
  return (
    <Shell>
      <main className={roomPageClass}>
        {header()}
        <section className="mx-auto my-[25px] mb-[60px] flex w-full max-w-[600px] flex-col items-center gap-6">
          {roundLabel}
          <h2 className="font-heading text-[26px] font-bold">Placar após a rodada {game.round}</h2>
          <PartialPodium players={podiumPlayers} previousOrder={previousOrder} selfId={playerId.current} higherIsBetter format={formatPoints} />
          {myGain !== undefined && <p className="text-sm text-[#c9c4dd]">Você fez +{formatPoints(myGain)} nesta rodada.</p>}
          {isHost ? (
            <GameActions>
              {game.round < game.roundCount ? (
                <GameButton onClick={() => startRound(game.round + 1)}>
                  <SkipForward /> Próxima rodada
                </GameButton>
              ) : (
                <GameButton variant="warning" onClick={finishGame}>
                  <Trophy /> Ver pódio
                </GameButton>
              )}
            </GameActions>
          ) : (
            <p className={roomDescriptionClass}>Aguarde o anfitrião seguir.</p>
          )}
        </section>
      </main>
    </Shell>
  );
}
