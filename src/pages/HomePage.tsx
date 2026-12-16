import { Link } from "react-router-dom";

import { Shell } from "@/components";
import { GameIcon } from "@/components/games/GameIcon";
import { games, type Game } from "@/constants/games";
import { useGameStore } from "@/lib/store";

const base = import.meta.env.BASE_URL;
const groups = [
  { title: "Com a galera", list: games.filter((game) => !game.local) },
  { title: "Um aparelho só", list: games.filter((game) => game.local) },
];
const featured = games[0];

const tint = (color: string, amount: number) => `color-mix(in srgb, ${color} ${amount}%, #000)`;

/** Faixa de jogos com rolagem horizontal. */
function Rail({ title, list }: { title: string; list: Game[] }) {
  return (
    <section aria-label={title} className="pt-4 lg:px-4 lg:pt-3">
      <div className="mb-2 flex items-baseline justify-between px-4">
        <h2 className="font-game-pixel text-[13px] font-bold text-white">{title}</h2>
        <span className="text-xs text-muted-foreground">{list.length} jogos</span>
      </div>
      <ul className="flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:grid lg:grid-cols-6 lg:overflow-visible">
        {list.map((game) => (
          <li key={game.id} className="w-28 shrink-0 snap-start lg:w-auto">
            <Link to={`/${game.id}`} className="group flex flex-col gap-1.5 text-center">
              <span
                className="grid h-20 place-items-center rounded-[10px] border lg:h-16 group-hover:brightness-125 group-focus-visible:ring-2 group-focus-visible:ring-ring"
                style={{ borderColor: game.color, background: tint(game.color, 18) }}>
                <GameIcon id={game.id} size={48} />
              </span>
              <span className="truncate font-game-pixel text-[10px] text-white">{game.short ?? game.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Home() {
  const { profile, lastRoomID, lastGameType } = useGameStore();
  const lastGame = games.find((game) => game.id === lastGameType);

  return (
    <Shell>
      <main className="mx-auto w-full max-w-[480px] pb-5 lg:max-w-none">
        <div className="relative h-[272px] overflow-hidden lg:aspect-[1048/260] lg:h-auto">
          <picture>
            <source media="(min-width: 1024px) and (prefers-reduced-motion: reduce)" srcSet={`${base}hero-home-wide-still.png`} />
            <source media="(min-width: 1024px)" srcSet={`${base}hero-home-wide.png`} />
            <source media="(prefers-reduced-motion: reduce)" srcSet={`${base}hero-home-still.png`} />
            <img
              src={`${base}hero-home.png`}
              alt="Lobo uivando num penhasco sobre a cidade neon"
              className="absolute inset-0 size-full object-cover object-right-bottom [image-rendering:pixelated]"
            />
          </picture>
          <div className="relative px-4 pt-[calc(24px+env(safe-area-inset-top))] lg:px-8 lg:pt-8">
            <h1 className="font-[Monoton] text-[32px] leading-[1.2] lg:text-[52px] font-normal text-white [text-shadow:0_0_8px_var(--neon-pink),0_0_22px_var(--neon-pink)]">
              ALCATEIA <br className="lg:hidden" />
              GAMES
            </h1>
          </div>
        </div>

        {!profile.name.trim() && (
          <Link to="/perfil" className="mx-4 mt-3 flex min-h-[60px] items-center justify-between gap-3 rounded-xl border-2 border-secondary bg-card px-3.5 lg:mx-8">
            <span className="text-[13px]">Como a alcateia vai te chamar?</span>
            <span className="shrink-0 font-game-pixel text-[11px] text-secondary">DEFINIR &gt;</span>
          </Link>
        )}
        {lastRoomID && lastGame && (
          <Link
            to={`/${lastGame.id}?pin=${lastRoomID}`}
            className="mx-4 mt-3 flex min-h-[60px] items-center justify-between gap-3 rounded-xl border-2 border-accent bg-[#2a2112] px-3.5 lg:hidden">
            <span className="min-w-0 truncate text-[13px]">
              Sala ativa · {lastGame.short ?? lastGame.title} · <b>{lastRoomID}</b>
            </span>
            <span className="shrink-0 font-game-pixel text-[11px] text-accent">VOLTAR &gt;</span>
          </Link>
        )}

        <Link
          to={`/${featured.id}`}
          className="mx-4 mt-3 flex min-h-[136px] lg:mx-8 lg:min-h-[100px] items-center gap-3 rounded-2xl border-2 border-primary bg-card p-3 shadow-[0_0_16px_color-mix(in_srgb,var(--neon-pink)_60%,transparent)]">
          <span className="grid h-[108px] w-[104px] shrink-0 lg:h-[76px] lg:w-[76px] place-items-center rounded-[10px]" style={{ background: tint(featured.color, 26) }}>
            <GameIcon id={featured.id} size={72} />
          </span>
          <span className="flex min-w-0 flex-col gap-2">
            <span className="text-xs text-accent">JOGO DA NOITE</span>
            <span className="font-game-pixel text-lg">{featured.title}</span>
            <span className="text-[13px] leading-snug text-muted-foreground">{featured.description}</span>
          </span>
        </Link>

        <div id="jogos">
          {groups.map((group) => (
            <Rail key={group.title} {...group} />
          ))}
        </div>
      </main>
    </Shell>
  );
}
