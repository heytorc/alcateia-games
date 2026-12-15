import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Copy, LogIn, Play, Plus, RotateCcw, Share2, SkipForward, Square, Trophy } from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { motion, useReducedMotion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import { useNavigate } from "react-router-dom";
import { celebrate, GameActions, GameDialogFooter, GameHeader, SettingRow, Shell, Switch } from "@/components";
import { BottomSheet } from "@/components/BottomSheet";
import { ErrorPage } from "@/components/ErrorPage";
import { NeonSlider } from "@/components/NeonSlider";
import { Badge } from "@/components/ui/badge";
import { GameButton } from "@/components/games/GameButton";
import { GameIcon } from "@/components/games/GameIcon";
import { JoinRoomDialog } from "@/components/games/JoinRoomDialog";
import { LedDigit } from "@/components/games/LedDigits";
import { LedSign } from "@/components/games/LedSign";
import { NumPad } from "@/components/games/NumPad";
import { PartialPodium, type PodiumPlayer } from "@/components/games/PartialPodium";
import type { PlayerListItem } from "@/components/games/PlayerList";
import { RoomDirectory } from "@/components/games/RoomDirectory";
import { roomDescriptionClass, roomHeadingClass, roomPageClass } from "@/components/games/room-styles";
import { WolfFieldLobby } from "@/components/games/WolfFieldLobby";
import { chutaCategoryLabel, chutaDifficultyLabel, chutaQuestions, type ChutaQuestion } from "@/constants/chuta-questions";
import { useChutaQuestions } from "@/hooks/useWords";
import { isHostRoom, setHostRoom, useRestoreRoom } from "@/hooks/useRestoreRoom";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useOnline } from "@/hooks/useOnline";
import { useRoomWake } from "@/hooks/useRoomWake";
import { playDrawSound, playFailSound, playSuccessHorn, playTickSound, playTuningSound } from "@/lib/audio";
import {
  addScores,
  addStats,
  candidatesFor,
  type ChutaConfig,
  defaultConfig,
  drawQuestionIndex,
  estimateMinutes,
  type Guesses,
  nightWorst,
  normalizeConfig,
  parseGuess,
  rankGuesses,
  ROUNDS_MAX,
  ROUNDS_MIN,
  sanitizeGuess,
  scoreRound,
  SECONDS_MAX,
  SECONDS_MIN,
  SECONDS_STEP,
  gainTotal,
  standings as computeStandings,
  type RoundGain,
  type Stats,
  VOTE_SECONDS,
  type Votes,
  worstIds,
} from "@/lib/chuta-rules";
import { supabase } from "@/lib/realtime";
import { createRoomSync, syncStorageKey, type RoomSync } from "@/lib/room-sync";
import { useGameStore } from "@/lib/store";
import { createRoomPin, tabClientId } from "@/lib/utils";

type Person = { name: string; avatar: string };
type Phase = "guess" | "vote" | "reveal";
type Round = {
  round: number;
  config: ChutaConfig;
  question: ChutaQuestion;
  phase: Phase;
  startedAt: number;
  voteStartedAt: number;
  /** Placar de antes da rodada, para o pódio parcial mostrar quem subiu. */
  startTotals: Record<string, number>;
  /** Ao vivo, a revelação toca a animação; num replay, mostra o resultado direto. */
  animate: boolean;
};

type RoundStartPayload = {
  round: number;
  question: ChutaQuestion;
  /** Textos das perguntas já sorteadas na partida (a pergunta vai inteira no payload, então o banco pode mudar). */
  used: string[];
  config: ChutaConfig;
  totals: Record<string, number>;
  stats: Stats;
  startedAt: number;
};
type GuessPayload = { round: number; playerId: string; value: number };
type VoteOpenPayload = { round: number; startedAt: number };
type VotePayload = { round: number; voterId: string; targetId: string };
type RevealPayload = {
  round: number;
  guesses: Guesses;
  votes: Votes;
  gains: Record<string, RoundGain>;
  totals: Record<string, number>;
  stats: Stats;
};

/** Folga do anfitrião ao fechar por tempo: dá chance a um envio que ainda está a caminho. */
const GRACE_MS = 1000;
const DIGIT_STEP_MS = 450;
const WORST_LINES = [
  "Achei que era mais ou menos isso aí!",
  "Foi o corretor do celular, juro.",
  "Eu sabia... só não lembrava.",
  "Chutei com o coração.",
  "Na minha cabeça fazia todo sentido.",
  "Alguém me explica essa conta?",
];

/** Milhar com ponto, menos nos anos ("1500", não "1.500"). */
const formatNumber = (value: number, unit = "") => (unit === "ano" ? String(value) : value.toLocaleString("pt-BR"));
const worstLine = (round: number, id: string) => WORST_LINES[(round + id.length) % WORST_LINES.length];
const secondsLeft = (until: number, now: number) => Math.max(0, Math.ceil((until - now) / 1000));

export function ChutaGame() {
  const navigate = useNavigate();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const online = useOnline();
  const reduceMotion = useReducedMotion();
  const { profile, soundEnabled, setLastRoom } = useGameStore();
  const [room, setRoom] = useState("");
  const [joined, setJoined] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [roomClosed, setRoomClosed] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [config, setConfig] = useState<ChutaConfig>(defaultConfig);
  const [players, setPlayers] = useState<Record<string, Person>>({});
  /** Todos que já passaram pela sala: quem sai continua no placar. */
  const [known, setKnown] = useState<Record<string, Person>>({});
  const [game, setGame] = useState<Round | null>(null);
  const [guesses, setGuesses] = useState<Guesses>({});
  const [votes, setVotes] = useState<Votes>({});
  const [gains, setGains] = useState<Record<string, RoundGain>>({});
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [stats, setStats] = useState<Stats>({});
  const [finished, setFinished] = useState(false);
  const [draft, setDraft] = useState("");
  const [pick, setPick] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const playerId = useRef(tabClientId());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const syncRef = useRef<RoomSync | null>(null);
  /** Estado lido pelos handlers do canal e pelas ações do anfitrião (fecham sobre o primeiro render). */
  const gameRef = useRef<Round | null>(null);
  const guessesRef = useRef<Guesses>({});
  const votesRef = useRef<Votes>({});
  const totalsRef = useRef<Record<string, number>>({});
  const statsRef = useRef<Stats>({});
  const questions = useChutaQuestions(chutaQuestions);
  const questionsRef = useRef(questions);
  questionsRef.current = questions;
  const usedRef = useRef<string[]>([]);
  const settingsSnapshot = useRef<ChutaConfig | null>(null);
  /** Config da sala recém-criada: o anfitrião a anuncia ao entrar no canal, para quem chegar ver as regras certas. */
  const announceConfig = useRef<ChutaConfig | null>(null);

  useRestoreRoom("chuta", (restoredPin) => {
    setRoom(restoredPin);
    setJoined(true);
    setIsHost(isHostRoom("chuta", restoredPin));
  });

  const roster: PlayerListItem[] = Object.entries(players).map(([id, player]) => ({
    id,
    ...player,
    tag: id === playerId.current ? (isHost ? "HOST" : "VOCÊ") : undefined,
  }));
  const people = useMemo(() => ({ ...known, ...players }), [known, players]);
  const presentIds = Object.keys(players);
  const nameOf = (id: string) => people[id]?.name ?? "Jogador que saiu";
  const avatarOf = (id: string) => people[id]?.avatar ?? "🐺";
  const question = game?.question;

  const updateGame = (next: Round | null) => {
    gameRef.current = next;
    setGame(next);
  };
  const updateGuesses = (next: Guesses) => {
    guessesRef.current = next;
    setGuesses(next);
  };
  const updateVotes = (next: Votes) => {
    votesRef.current = next;
    setVotes(next);
  };
  const updateTotals = (next: Record<string, number>) => {
    totalsRef.current = next;
    setTotals(next);
  };
  const updateStats = (next: Stats) => {
    statsRef.current = next;
    setStats(next);
  };

  const applyRoundStart = (payload: RoundStartPayload, replay: boolean) => {
    setConfig(payload.config);
    usedRef.current = payload.used;
    // Ao vivo, conta a partir de agora; num replay, do horário do anfitrião (pode haver diferença de relógio).
    const startedAt = replay ? payload.startedAt : Date.now();
    updateGame({
      round: payload.round,
      config: payload.config,
      question: payload.question,
      phase: "guess",
      startedAt,
      voteStartedAt: 0,
      startTotals: payload.totals,
      animate: !replay,
    });
    updateGuesses({});
    updateVotes({});
    setGains({});
    updateTotals(payload.totals);
    updateStats(payload.stats);
    setDraft("");
    setPick(null);
    setFinished(false);
  };

  const applyGuess = (payload: GuessPayload) => {
    const current = gameRef.current;
    if (!current || current.round !== payload.round || current.phase !== "guess") return;
    updateGuesses({ ...guessesRef.current, [payload.playerId]: payload.value });
  };

  const applyVoteOpen = (payload: VoteOpenPayload, replay: boolean) => {
    const current = gameRef.current;
    if (!current || current.round !== payload.round || current.phase !== "guess") return;
    updateGame({ ...current, phase: "vote", voteStartedAt: replay ? payload.startedAt : Date.now() });
    if (!replay) playTuningSound(useGameStore.getState().soundEnabled);
  };

  const applyVote = (payload: VotePayload) => {
    const current = gameRef.current;
    if (!current || current.round !== payload.round || current.phase !== "vote") return;
    updateVotes({ ...votesRef.current, [payload.voterId]: payload.targetId });
  };

  const applyReveal = (payload: RevealPayload) => {
    const current = gameRef.current;
    if (!current || current.round !== payload.round || current.phase === "reveal") return;
    updateGame({ ...current, phase: "reveal" });
    updateGuesses(payload.guesses);
    updateVotes(payload.votes);
    setGains(payload.gains);
    updateTotals(payload.totals);
    updateStats(payload.stats);
  };

  const applyLobbyReset = () => {
    usedRef.current = [];
    updateGame(null);
    updateGuesses({});
    updateVotes({});
    setGains({});
    updateTotals({});
    updateStats({});
    setDraft("");
    setPick(null);
    setFinished(false);
    setLastRoom(room, "chuta");
  };

  const sharedRef = useRef({ isHost, config });
  sharedRef.current = { isHost, config };

  const reconnectKey = useRoomWake(channelRef, joined, () => void syncRef.current?.request());

  useEffect(() => {
    const client = supabase;
    if (!joined || !client || !room) return;
    const channel = client.channel(`chuta:${room}`, { config: { presence: { key: playerId.current } } });
    const sync = createRoomSync({
      channel,
      selfId: playerId.current,
      isHost: () => sharedRef.current.isHost,
      storageKey: syncStorageKey("chuta", room),
      resetEvents: ["round-start", "back-to-lobby"],
      handlers: {
        "update-config": (payload: ChutaConfig) => setConfig(normalizeConfig(payload)),
        "round-start": (payload: RoundStartPayload, { replay }) => applyRoundStart(payload, replay),
        guess: (payload: GuessPayload) => applyGuess(payload),
        "vote-open": (payload: VoteOpenPayload, { replay }) => applyVoteOpen(payload, replay),
        vote: (payload: VotePayload) => applyVote(payload),
        reveal: (payload: RevealPayload) => applyReveal(payload),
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
        setLastRoom(room, "chuta");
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

  useEffect(() => {
    if (!finished) return;
    celebrate();
    playSuccessHorn(useGameStore.getState().soundEnabled);
  }, [finished]);

  // ---- Ações do anfitrião (leem o estado pelas refs) ----

  const doReveal = async () => {
    const current = gameRef.current;
    if (!current || current.phase === "reveal") return;
    const answer = current.question.answer;
    const roundGuesses = guessesRef.current;
    const roundGains = scoreRound(roundGuesses, votesRef.current, answer);
    const payload: RevealPayload = {
      round: current.round,
      guesses: roundGuesses,
      votes: votesRef.current,
      gains: roundGains,
      totals: addScores(totalsRef.current, roundGains),
      stats: addStats(statsRef.current, roundGuesses, answer),
    };
    applyReveal(payload);
    await syncRef.current?.send("reveal", payload);
  };

  const closeGuess = async () => {
    const current = gameRef.current;
    if (!current || current.phase !== "guess") return;
    // Sem pelo menos 2 chutes não há quem eleger o pior: vai direto para a revelação.
    if (Object.keys(guessesRef.current).length < 2) return doReveal();
    const payload: VoteOpenPayload = { round: current.round, startedAt: Date.now() };
    applyVoteOpen(payload, false);
    await syncRef.current?.send("vote-open", payload);
  };

  const startRound = async (nextRound = 1) => {
    if (!channelRef.current) return;
    const roundConfig = normalizeConfig(sharedRef.current.config);
    if (nextRound === 1) {
      usedRef.current = [];
      totalsRef.current = {};
      statsRef.current = {};
    }
    const bank = questionsRef.current;
    const picked = bank[
      drawQuestionIndex(
        bank.length,
        bank.flatMap((item, index) => (usedRef.current.includes(item.text) ? [index] : [])),
      )
    ];
    const payload: RoundStartPayload = {
      round: nextRound,
      question: picked,
      used: [...usedRef.current, picked.text],
      config: roundConfig,
      totals: nextRound === 1 ? {} : totalsRef.current,
      stats: nextRound === 1 ? {} : statsRef.current,
      startedAt: Date.now(),
    };
    applyRoundStart(payload, false);
    playDrawSound(soundEnabled);
    await syncRef.current?.send("round-start", payload);
  };

  // Relógio da rodada: todos atualizam a tela; o anfitrião fecha a fase quando o tempo acaba.
  const clockKey = game && game.phase !== "reveal" ? `${game.round}:${game.phase}` : null;
  useEffect(() => {
    if (!clockKey) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      const current = gameRef.current;
      if (!current || !current.config.timed) return;
      const deadline = current.phase === "guess" ? current.startedAt + current.config.seconds * 1000 : current.voteStartedAt + VOTE_SECONDS * 1000;
      const left = Math.ceil((deadline - time) / 1000);
      const locked = current.phase === "guess" ? guessesRef.current[playerId.current] !== undefined : votesRef.current[playerId.current] !== undefined;
      if (left > 0 && left <= 5 && !locked) playTickSound(useGameStore.getState().soundEnabled);
      if (!sharedRef.current.isHost || time < deadline + GRACE_MS) return;
      if (current.phase === "guess") void closeGuess();
      else void doReveal();
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
    // `closeGuess` e `doReveal` leem o estado pelas refs
  }, [clockKey]);

  // Todos os presentes enviaram o chute ou o voto: o anfitrião avança sozinho.
  const guessCount = Object.keys(guesses).length;
  const voteCount = Object.keys(votes).length;
  const phase = game?.phase;
  useEffect(() => {
    if (!isHost || !game || presentIds.length === 0) return;
    if (phase === "guess" && presentIds.every((id) => guesses[id] !== undefined)) void closeGuess();
    if (phase === "vote" && presentIds.filter((id) => candidatesFor(id, guesses).length > 0).every((id) => votes[id] !== undefined)) void doReveal();
    // `closeGuess` e `doReveal` leem o estado pelas refs
  }, [isHost, game?.round, phase, guessCount, voteCount, presentIds.join()]);

  // ---- Ações de qualquer jogador ----

  const myGuess = guesses[playerId.current];
  const myVote = votes[playerId.current];

  const sendGuess = async () => {
    const current = gameRef.current;
    const value = parseGuess(draft);
    if (!current || current.phase !== "guess" || value === null || guessesRef.current[playerId.current] !== undefined) return;
    if (current.config.timed && Date.now() >= current.startedAt + current.config.seconds * 1000) return;
    const payload: GuessPayload = { round: current.round, playerId: playerId.current, value };
    applyGuess(payload);
    if ("vibrate" in navigator) navigator.vibrate(40);
    await syncRef.current?.send("guess", payload);
  };

  const sendVote = async () => {
    const current = gameRef.current;
    if (!current || current.phase !== "vote" || !pick || !candidatesFor(playerId.current, guessesRef.current).includes(pick)) return;
    const payload: VotePayload = { round: current.round, voterId: playerId.current, targetId: pick };
    applyVote(payload);
    if ("vibrate" in navigator) navigator.vibrate(40);
    await syncRef.current?.send("vote", payload);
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

  // ---- Sala ----

  const joinUrl = room ? `${window.location.origin}${import.meta.env.BASE_URL}chuta?pin=${room}` : "";

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* sem permissão da área de transferência: o link continua no QR */
    }
  };

  const shareResult = async () => {
    const [first] = computeStandings(totals);
    const worst = nightWorst(stats);
    const text = `Quase Lá: ${first ? `${nameOf(first.id)} ganhou com ${first.points} pts` : "partida encerrada"}${worst ? `. Pior chutador da noite: ${nameOf(worst)}` : ""}. Joga com a gente!`;
    try {
      if (navigator.share) await navigator.share({ title: "Quase Lá", text, url: joinUrl });
      else {
        await navigator.clipboard.writeText(`${text} ${joinUrl}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      /* compartilhamento cancelado */
    }
  };

  const joinListedRoom = (listedRoom: string) => {
    if (!profile.name.trim()) return;
    setRoom(listedRoom);
    setIsHost(false);
    setJoined(true);
  };

  const createRoom = () => {
    if (!profile.name.trim()) return;
    const normalized = normalizeConfig(config);
    setConfig(normalized);
    announceConfig.current = normalized;
    setCreateDialogOpen(false);
    const newPin = createRoomPin();
    setRoom(newPin);
    setRoomClosed(false);
    setIsHost(true);
    setHostRoom("chuta", newPin, true);
    setJoined(true);
    setFinished(false);
    navigate(`?pin=${newPin}`);
  };

  const joinRoom = () => {
    if (!profile.name.trim() || !room.trim()) return;
    setRoomClosed(false);
    setIsHost(false);
    setJoined(true);
    setFinished(false);
    navigate(`?pin=${room}`);
  };

  const openSettings = () => {
    settingsSnapshot.current = sharedRef.current.config;
    setSettingsOpen(true);
  };

  const closeSettings = () => {
    if (settingsSnapshot.current) setConfig(settingsSnapshot.current);
    setSettingsOpen(false);
  };

  const saveSettings = async () => {
    const next = normalizeConfig(config);
    setConfig(next);
    setSettingsOpen(false);
    await syncRef.current?.send("update-config", next);
  };

  const resetRoomState = () => {
    usedRef.current = [];
    setJoined(false);
    setLastRoom(null, null);
    setFinished(false);
    updateGame(null);
    updateGuesses({});
    updateVotes({});
    updateTotals({});
    updateStats({});
    navigate({ search: "" }, { replace: true });
  };

  const closeRoom = async () => {
    const channel = channelRef.current;
    if (channel) await channel.send({ type: "broadcast", event: "room-closed", payload: {} });
    if (channel && supabase) await supabase.removeChannel(channel);
    syncRef.current?.clear();
    setHostRoom("chuta", room, false);
    resetRoomState();
  };

  const leaveRoom = async () => {
    const channel = channelRef.current;
    if (channel && supabase) await supabase.removeChannel(channel);
    resetRoomState();
  };

  const leaveConfig = { host: isHost, onConfirm: isHost ? closeRoom : leaveRoom };

  const configForm = (
    <div className="mb-4 flex flex-col gap-4">
      <NeonSlider label="Rodadas" value={config.rounds} min={ROUNDS_MIN} max={ROUNDS_MAX} onChange={(rounds) => setConfig((current) => ({ ...current, rounds }))} />
      <SettingRow label="Limite de tempo" description="Desligado, a rodada fecha quando todos enviam ou o anfitrião encerra.">
        <Switch checked={config.timed} onChange={(timed) => setConfig((current) => ({ ...current, timed }))} />
      </SettingRow>
      {config.timed && (
        <NeonSlider
          label="Tempo para chutar"
          unit="s"
          value={config.seconds}
          min={SECONDS_MIN}
          max={SECONDS_MAX}
          step={SECONDS_STEP}
          onChange={(seconds) => setConfig((current) => ({ ...current, seconds }))}
        />
      )}
      <p className="text-xs leading-5 text-[#9b97b2]">
        Partida de cerca de {estimateMinutes(config)} min.{config.timed ? ` A votação do pior chutador leva ${VOTE_SECONDS} s.` : ""}
      </p>
    </div>
  );

  // ---- Telas ----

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
            title="Quase Lá"
            actions={
              !isDesktop && (
                <RoomDirectory variant="drawer" game="chuta" isHosting={false} hostName="" hostAvatar="" pin="" disabled={!profile.name.trim()} onJoin={joinListedRoom} />
              )
            }
          />
          <section className="grid w-full items-start gap-8 py-10 md:grid-cols-2 md:gap-12 md:py-16">
            <div className="flex flex-col items-center gap-5 text-center md:items-start md:text-left">
              <GameIcon id="chuta" size={57} />
              <h2 className={roomHeadingClass}>Quem chuta mais perto?</h2>
              <p className={roomDescriptionClass}>
                Aparece uma pergunta de conhecimentos gerais com resposta em número. Todo mundo chuta, depois a turma vota em quem chutou pior. Chute mais
                perto vale 2 pontos; acertar o pior chutador vale 1.
              </p>
              {!profile.name && <p className="text-sm text-[#ffd0d0]">Defina seu nome pelo perfil na barra superior antes de entrar em uma sala.</p>}
              <GameActions className="md:mx-0 md:justify-start">
                <GameButton variant="game" onClick={() => setCreateDialogOpen(true)}>
                  <Plus /> Criar sala
                </GameButton>
                <GameButton variant="info" onClick={() => setJoinDialogOpen(true)}>
                  <LogIn /> Entrar na sala
                </GameButton>
              </GameActions>
            </div>
            {isDesktop && <RoomDirectory game="chuta" isHosting={false} hostName="" hostAvatar="" pin="" disabled={!profile.name.trim()} onJoin={joinListedRoom} />}
          </section>
          <BottomSheet
            open={createDialogOpen}
            onOpenChange={setCreateDialogOpen}
            title="Criar sala"
            description="Defina as regras da partida antes de chamar a alcateia."
            footer={
              <GameDialogFooter>
                <GameButton variant="special" onClick={() => setCreateDialogOpen(false)}>
                  Cancelar
                </GameButton>
                <GameButton variant="game" onClick={createRoom}>
                  Criar sala
                </GameButton>
              </GameDialogFooter>
            }>
            {configForm}
          </BottomSheet>
          <JoinRoomDialog open={joinDialogOpen} onOpenChange={setJoinDialogOpen} pin={room} onPinChange={setRoom} onConfirm={joinRoom} />
        </main>
      </Shell>
    );

  if (finished) {
    const ranking = computeStandings(totals);
    const champions = ranking.filter((entry) => entry.rank === 1);
    const worst = nightWorst(stats);
    const podium = ranking.filter((entry) => entry.rank <= 3).slice(0, 3);
    // Pódio clássico: o 2º à esquerda, o 1º no meio e o 3º à direita.
    const distinct = podium.length === 3 && new Set(podium.map((entry) => entry.rank)).size === 3;
    const order = distinct ? [1, 0, 2] : podium.map((_, index) => index);
    const heights = ["h-28", "h-20", "h-14"];
    return (
      <Shell>
        <main className={roomPageClass}>
          <GameHeader title="Quase Lá" room={{ pin: room, players: roster }} leave={leaveConfig} />
          <section className="mx-auto my-[30px] flex w-full max-w-[600px] flex-col items-center gap-6 text-center">
            <Trophy className="text-[#fdcb6e]" size={48} aria-hidden="true" />
            <Badge variant="outline">FIM DE JOGO</Badge>
            <h2 className="font-heading text-[30px] font-bold">{champions.length === 1
                ? `${nameOf(champions[0].id)} é o campeão!`
                : champions.length > 1
                  ? `Empate no topo: ${champions.map((entry) => nameOf(entry.id)).join(", ")}`
                  : "Partida encerrada"}</h2>
            <ol aria-label="Pódio" className="flex w-full items-end justify-center gap-2">
              {order.map((index) => {
                const entry = podium[index];
                return (
                  <li key={entry.id} className="flex w-[30%] flex-col items-center gap-1.5">
                    <span className="text-3xl" aria-hidden="true">
                      {avatarOf(entry.id)}
                    </span>
                    <span className="max-w-full truncate text-sm">{nameOf(entry.id)}</span>
                    <span className="font-game-pixel text-xs text-[#fdcb6e]">{entry.points} pts</span>
                    <div
                      className={`grid w-full place-items-center rounded-t-md border-2 border-[#fdcb6e] bg-[#150d33] font-game-pixel text-2xl text-[#fdcb6e] ${heights[entry.rank - 1] ?? "h-12"}`}>
                      {entry.rank}º
                    </div>
                  </li>
                );
              })}
            </ol>
            {worst && (
              <div className="flex w-full items-center gap-3 rounded-md border-2 border-[#ff4552] bg-[#2a0f1c] p-3 text-left shadow-[0_0_16px_rgba(255,69,82,.45)]">
                <img src={`${import.meta.env.BASE_URL}wolves/alert.gif`} alt="" width={64} className="shrink-0 [image-rendering:pixelated]" />
                <div className="flex flex-col gap-1">
                  <span className="w-fit rounded-md bg-[#ff4552] px-2 py-0.5 font-game-pixel text-[11px] text-white">PIOR CHUTADOR DA NOITE</span>
                  <strong className="font-game-pixel text-lg">
                    {avatarOf(worst)} {nameOf(worst)}
                  </strong>
                  <small className="text-xs text-[#ffb3b8]">
                    Foi o mais longe em {stats[worst].worst} {stats[worst].worst === 1 ? "rodada" : "rodadas"}.
                  </small>
                </div>
              </div>
            )}
            <GameActions>
              {isHost && (
                <GameButton variant="game" onClick={backToLobby}>
                  <RotateCcw /> Jogar de novo
                </GameButton>
              )}
              <GameButton variant="info" onClick={shareResult}>
                {copied ? <Check /> : <Share2 />} {copied ? "Copiado!" : "Compartilhar resultado"}
              </GameButton>
            </GameActions>
          </section>
        </main>
      </Shell>
    );
  }

  if (!game || !question) {
    // Lobby.
    const timeText = config.timed ? `${config.seconds} s por chute` : "sem limite de tempo";
    return (
      <Shell>
        <main className={roomPageClass}>
          <GameHeader title="Quase Lá" room={{ pin: room, players: roster }} onSettings={isHost ? openSettings : undefined} leave={leaveConfig} />
          <div className="my-10 flex w-full flex-col items-center gap-6 text-center">
            <h2 className={roomHeadingClass}>Alcateia reunida</h2>
            <WolfFieldLobby players={roster} room={room} />
            <div className="flex w-full max-w-[420px] items-center gap-4 rounded-md border-2 border-[#4a34a8] bg-[#150d33] p-4 text-left">
              <div className="rounded-md bg-white p-2">
                <QRCodeSVG value={joinUrl} size={104} role="img" aria-label="QR code para entrar na sala" />
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <span className="text-xs text-[#9b97b2]">Leia o QR ou use o PIN {room} para entrar.</span>
                <GameButton size="sm" variant="special" onClick={copyLink}>
                  {copied ? <Check /> : <Copy />} {copied ? "Copiado!" : "Copiar link"}
                </GameButton>
              </div>
            </div>
            <ul aria-label="Configurações da sala" className="flex flex-wrap justify-center gap-2 text-xs">
              <li className="rounded-full border border-[#4a34a8] px-3 py-1.5">{config.rounds} rodadas</li>
              <li className="rounded-full border border-[#4a34a8] px-3 py-1.5">{timeText}</li>
              <li className="rounded-full border border-[#4a34a8] px-3 py-1.5">≈ {estimateMinutes(config)} min</li>
            </ul>
            {isHost ? (
              <GameActions>
                <GameButton variant="game" disabled={presentIds.length < 3} onClick={() => startRound(1)}>
                  <Play /> Começar jogo
                </GameButton>
              </GameActions>
            ) : (
              <p className={roomDescriptionClass}>Aguarde o anfitrião começar o jogo.</p>
            )}
            {isHost && presentIds.length < 3 && <small className="text-xs text-[#bcb5cf]">É preciso pelo menos 3 jogadores na sala.</small>}
            <RoomDirectory
              game="chuta"
              isHosting={isHost}
              showList={false}
              hostName={profile.name}
              hostAvatar={profile.avatar}
              pin={room}
              rounds={config.rounds}
              onJoin={() => undefined}
            />
          </div>
          <BottomSheet
            open={settingsOpen}
            onOpenChange={(open) => !open && closeSettings()}
            title="Configurações da sala"
            description="As mudanças valem para todos os jogadores da sala."
            footer={
              <GameDialogFooter>
                <GameButton variant="special" onClick={closeSettings}>
                  Cancelar
                </GameButton>
                <GameButton variant="game" onClick={saveSettings}>
                  Salvar
                </GameButton>
              </GameDialogFooter>
            }>
            {configForm}
          </BottomSheet>
        </main>
      </Shell>
    );
  }

  // Rodada em andamento.
  const roundConfig = game.config;
  const guessDeadline = game.startedAt + roundConfig.seconds * 1000;
  const voteDeadline = game.voteStartedAt + VOTE_SECONDS * 1000;
  const deadline = game.phase === "guess" ? guessDeadline : voteDeadline;
  const left = secondsLeft(deadline, now);
  const timeUp = roundConfig.timed && now >= deadline;
  const totalSeconds = game.phase === "guess" ? roundConfig.seconds : VOTE_SECONDS;
  const lastRound = game.round >= roundConfig.rounds;
  const candidates = candidatesFor(playerId.current, guesses);

  const timer = roundConfig.timed && game.phase !== "reveal" && (
    <div className="flex w-full items-center gap-3">
      <LedSign color={left <= 5 ? "#ff3b3b" : "#00cec9"} className="min-w-[88px] text-center">
        {left}s
      </LedSign>
      <div
        role="progressbar"
        aria-label="Tempo restante"
        aria-valuemin={0}
        aria-valuemax={totalSeconds}
        aria-valuenow={left}
        className="h-3.5 flex-1 overflow-hidden rounded-full border-2 border-[#00cec9]">
        <div className="h-full bg-[#00cec9] transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.min(100, (left / totalSeconds) * 100)}%` }} />
      </div>
    </div>
  );

  const statusChips = (done: (id: string) => boolean) => (
    <ul aria-label="Quem já enviou" className="flex flex-wrap justify-center gap-2">
      {Object.entries(players).map(([id, player]) => (
        <li
          key={id}
          className={`flex items-center gap-1 rounded-full border px-3 py-1 text-xs ${done(id) ? "border-[#2ecc71] text-[#7dffb0]" : "border-[#4a34a8] text-[#9b97b2]"}`}>
          {done(id) && <Check size={12} />}
          {player.name}
        </li>
      ))}
    </ul>
  );

  const questionCard = (
    <article aria-live="polite" className="neon-box flex w-full flex-col gap-3 rounded-md border border-[#4a34a8] bg-[#150d33] p-5 text-center [--neon-c:#f5a623]">
      <div className="flex flex-wrap justify-center gap-2">
        <Badge variant="outline">{chutaCategoryLabel[question.category]}</Badge>
        <Badge variant="outline">{chutaDifficultyLabel[question.difficulty]}</Badge>
      </div>
      <h2 className="font-game-pixel text-[clamp(17px,5vw,26px)] leading-snug text-white">{question.text}</h2>
      <span className="mx-auto w-fit rounded-md bg-[#ffe14a] px-3 py-1 text-sm text-[#0a0618]">resposta em {question.unit}</span>
    </article>
  );

  const hostControl = (label: string, onClick: () => void) =>
    isHost && (
      <GameActions>
        <GameButton variant="info" onClick={onClick}>
          <Square /> {label}
        </GameButton>
      </GameActions>
    );

  return (
    <Shell>
      <main className={roomPageClass}>
        <GameHeader title="Quase Lá" room={{ pin: room, players: roster }} leave={leaveConfig} />
        <section className="mx-auto my-[20px] mb-[60px] flex w-full max-w-[520px] flex-col items-center gap-5">
          <LedSign className="w-full max-w-[220px] text-center">
            {game.round}/{roundConfig.rounds}
          </LedSign>

          {game.phase === "guess" && (
            <>
              {questionCard}
              {timer}
              {myGuess !== undefined ? (
                <div className="flex w-full flex-col items-center gap-2 rounded-md border-2 border-[#2ecc71] bg-[#0a0618] p-4 shadow-[0_0_14px_rgba(46,204,113,.45)]">
                  <span className="text-xs text-[#9bf0bd]">Chute travado</span>
                  <strong className="font-game-pixel text-4xl text-white">
                    {formatNumber(myGuess, question.unit)} <span className="text-lg text-[#b9a9e6]">{question.unit}</span>
                  </strong>
                  <small className="text-xs text-[#9b97b2]">Agora é só rezar.</small>
                </div>
              ) : (
                <>
                  <output
                    aria-live="polite"
                    className="flex min-h-20 w-full items-center justify-end gap-2 rounded-md border-2 border-[#a6f7ff] bg-[#0a0618] px-5 font-game-pixel text-4xl text-white shadow-[inset_0_0_12px_rgba(20,228,245,.35)]">
                    {draft ? formatNumber(Number(draft), question.unit) : <span className="text-[#4a34a8]">0</span>}
                    <span className="text-lg text-[#b9a9e6]">{question.unit}</span>
                  </output>
                  <NumPad
                    disabled={timeUp}
                    canSubmit={draft !== ""}
                    onDigit={(digit) => setDraft((current) => sanitizeGuess(current + digit))}
                    onBackspace={() => setDraft((current) => current.slice(0, -1))}
                    onSubmit={sendGuess}
                  />
                  {timeUp && <small className="text-xs text-[#ffb3b8]">Acabou o tempo. Esse chute não vale.</small>}
                </>
              )}
              {statusChips((id) => guesses[id] !== undefined)}
              {hostControl(`Encerrar rodada (${guessCount}/${presentIds.length})`, () => void closeGuess())}
            </>
          )}

          {game.phase === "vote" && (
            <>
              <article className="w-full rounded-md border border-[#4a34a8] bg-[#150d33] p-4 text-center">
                <p className="font-game-pixel text-sm leading-snug text-[#b9a9e6]">{question.text}</p>
              </article>
              <div className="flex flex-col gap-1.5 text-center">
                <h2 className="font-game-pixel text-2xl text-[#ffe14a] [text-shadow:0_0_10px_#ffe14a]">Quem chutou pior?</h2>
                <p className="text-sm text-[#c2b9d1]">Só pelo apelido: os chutes aparecem na revelação. Acertou o pior? +1 ponto.</p>
              </div>
              {timer}
              {candidates.length === 0 ? (
                <p className={roomDescriptionClass}>Só você chutou. Aguarde a revelação.</p>
              ) : (
                <div role="radiogroup" aria-label="Escolha o pior chutador" className="flex w-full flex-col gap-2.5">
                  {candidates.map((id) => (
                    <GameButton
                      key={id}
                      role="radio"
                      aria-checked={pick === id}
                      variant={pick === id ? "game" : "special"}
                      disabled={timeUp}
                      className="min-h-14 justify-start"
                      onClick={() => setPick(id)}>
                      <span aria-hidden="true">{avatarOf(id)}</span> {nameOf(id)}
                      {myVote === id && <Check className="ml-auto" />}
                    </GameButton>
                  ))}
                  <GameButton variant="game" disabled={!pick || pick === myVote || timeUp} onClick={sendVote}>
                    {myVote ? "Trocar voto" : "Confirmar voto"}
                  </GameButton>
                </div>
              )}
              {statusChips((id) => votes[id] !== undefined)}
              {hostControl(`Encerrar votação (${voteCount}/${presentIds.length})`, () => void doReveal())}
            </>
          )}

          {game.phase === "reveal" && (
            <Reveal
              key={game.round}
              game={game}
              question={question}
              guesses={guesses}
              votes={votes}
              gains={gains}
              totals={totals}
              selfId={playerId.current}
              nameOf={nameOf}
              avatarOf={avatarOf}
              players={players}
              reduceMotion={Boolean(reduceMotion)}
              soundEnabled={soundEnabled}
              footer={
                isHost ? (
                  <GameActions>
                    {lastRound ? (
                      <GameButton variant="warning" onClick={finishGame}>
                        <Trophy /> Ver resultado
                      </GameButton>
                    ) : (
                      <GameButton onClick={() => startRound(game.round + 1)}>
                        <SkipForward /> Próxima rodada
                      </GameButton>
                    )}
                  </GameActions>
                ) : (
                  <p className={roomDescriptionClass}>Aguarde o anfitrião seguir.</p>
                )
              }
            />
          )}
        </section>
      </main>
    </Shell>
  );
}

type RevealProps = {
  game: Round;
  question: ChutaQuestion;
  guesses: Guesses;
  votes: Votes;
  gains: Record<string, RoundGain>;
  totals: Record<string, number>;
  selfId: string;
  nameOf: (id: string) => string;
  avatarOf: (id: string) => string;
  players: Record<string, Person>;
  reduceMotion: boolean;
  soundEnabled: boolean;
  footer: ReactNode;
};

/** Suspense com os dígitos da resposta acendendo um a um e, depois, ranking, pontos, Pior Chutador e placar. */
function Reveal({ game, question, guesses, votes, gains, totals, selfId, nameOf, avatarOf, players, reduceMotion, soundEnabled, footer }: RevealProps) {
  const digits = String(question.answer).split("");
  const animate = game.animate && !reduceMotion;
  const [shown, setShown] = useState(animate ? 0 : digits.length);
  const done = shown >= digits.length;
  const worst = worstIds(guesses, question.answer);
  const ranked = rankGuesses(guesses, question.answer);
  const silent = Object.keys(players).filter((id) => guesses[id] === undefined);

  useEffect(() => {
    if (!animate || done) return;
    const timer = setTimeout(() => setShown((current) => current + 1), DIGIT_STEP_MS);
    return () => clearTimeout(timer);
  }, [animate, done, shown]);

  const worstId = worst[0];
  useEffect(() => {
    if (done && animate && worst.includes(selfId)) playFailSound(soundEnabled);
    // toca uma vez, quando o resultado aparece
  }, [done]);

  const podiumPlayers: PodiumPlayer[] = [...new Set([...Object.keys(totals), ...Object.keys(players)])].map((id) => ({
    id,
    name: nameOf(id),
    avatar: avatarOf(id),
    excessMs: totals[id] ?? 0,
  }));
  const previousOrder = [...podiumPlayers]
    .sort((a, b) => (game.startTotals[b.id] ?? 0) - (game.startTotals[a.id] ?? 0))
    .map((player) => player.id);

  return (
    <div className="flex w-full flex-col items-center gap-5">
      <div className="neon-box flex w-full flex-col items-center gap-3 rounded-md border border-[#4a34a8] bg-[#150d33] p-4 [--neon-c:#ffe14a]">
        <span className="font-game-pixel text-sm text-[#14e4f5]">{done ? "A resposta é" : "A resposta é…"}</span>
        <div role="img" aria-label={done ? `${formatNumber(question.answer, question.unit)} ${question.unit}` : "Revelando a resposta"} className="flex h-20 items-center justify-center gap-1.5">
          {digits.map((digit, index) => (
            <LedDigit key={index} char={index < shown ? digit : " "} tone="amber" className="w-9" />
          ))}
          <span className="ml-2 font-game-pixel text-xl text-[#b9a9e6]">{question.unit}</span>
        </div>
      </div>

      {done && (
        <>
          <ol aria-label="Chutes por proximidade" className="grid w-full gap-2">
            {ranked.map((entry) => {
              const isWorst = worst.includes(entry.id);
              const gain = gains[entry.id];
              return (
                <li
                  key={entry.id}
                  className={`grid grid-cols-[28px_1fr_auto] items-center gap-3 rounded-md border-2 p-3 text-left ${
                    isWorst ? "border-[#ff4552] bg-[#2a0f1c] shadow-[0_0_12px_rgba(255,69,82,.5)]" : entry.rank === 1 ? "border-[#ffe14a] bg-[#150d33]" : "border-[#3a2a78] bg-[#150d33]"
                  }`}>
                  <span className="font-game-pixel text-base text-[#bbb5d3]">{entry.rank}º</span>
                  <span className="flex min-w-0 flex-col">
                    <strong className="truncate">
                      {avatarOf(entry.id)} {nameOf(entry.id)}
                      {entry.id === selfId && <span className="ml-2 text-xs text-[#9b97b2]">(você)</span>}
                    </strong>
                    <small className="text-xs text-[#b9a9e6]">
                      {formatNumber(entry.guess, question.unit)} {question.unit} · erro {formatNumber(entry.error)}
                    </small>
                    <small className="text-xs text-[#9bf0bd]">
                      {[gain?.close ? `+${gain.close} perto` : "", gain?.vote ? `+${gain.vote} voto certo` : ""].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                  <span className="font-game-pixel text-sm text-[#ffe14a]">+{gainTotal(gain)}</span>
                </li>
              );
            })}
            {silent.map((id) => (
              <li key={id} className="grid grid-cols-[28px_1fr_auto] items-center gap-3 rounded-md border-2 border-[#3a2a78] bg-[#150d33] p-3 text-left opacity-70">
                <span className="font-game-pixel text-base text-[#bbb5d3]">–</span>
                <span className="flex min-w-0 flex-col">
                  <strong className="truncate">
                    {avatarOf(id)} {nameOf(id)}
                  </strong>
                  <small className="text-xs text-[#b9a9e6]">sem chute</small>
                  <small className="text-xs text-[#9bf0bd]">{gains[id]?.vote ? `+${gains[id].vote} voto certo` : ""}</small>
                </span>
                <span className="font-game-pixel text-sm text-[#ffe14a]">+{gainTotal(gains[id])}</span>
              </li>
            ))}
          </ol>

          {worstId && (
            <motion.div
              initial={animate ? { x: 0 } : false}
              animate={animate ? { x: [0, -8, 8, -6, 6, 0] } : undefined}
              transition={{ duration: 0.5 }}
              className="flex w-full items-center gap-3 rounded-md border-2 border-[#ff4552] bg-[#2a0f1c] p-3 text-left shadow-[0_0_16px_rgba(255,69,82,.45)]">
              <img src={`${import.meta.env.BASE_URL}wolves/alert.gif`} alt="" width={72} className="shrink-0 [image-rendering:pixelated]" />
              <div className="flex min-w-0 flex-col gap-2">
                <span className="w-fit rounded-md bg-[#ff4552] px-2 py-0.5 font-game-pixel text-[11px] text-white">
                  PIOR CHUTADOR{worst.length > 1 ? "ES" : ""} DA RODADA
                </span>
                <p className="rounded-md bg-[#f3ecff] px-3 py-2 text-sm leading-snug text-[#0a0618]">
                  {worst.map(nameOf).join(" e ")}: “{worstLine(game.round, worstId)}”
                </p>
                <small className="text-xs text-[#ffb3b8]">
                  {Object.values(votes).filter((target) => worst.includes(target)).length} de {Object.keys(votes).length}{" "}
                  {Object.keys(votes).length === 1 ? "voto acertou" : "votos acertaram"} o pior.
                </small>
              </div>
            </motion.div>
          )}

          <div className="flex w-full flex-col gap-2">
            <h3 className="text-center text-base font-bold text-[#c2b9d1]">Placar</h3>
            <PartialPodium players={podiumPlayers} previousOrder={previousOrder} selfId={selfId} higherIsBetter format={(value) => `${value} pts`} />
          </div>
          {footer}
        </>
      )}
    </div>
  );
}
