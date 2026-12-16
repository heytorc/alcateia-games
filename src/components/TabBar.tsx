import { Gamepad2, LogIn, User } from "lucide-react";
import { Link, NavLink } from "react-router-dom";
import { games } from "@/constants/games";
import { useGameStore } from "@/lib/store";
import { Logo } from "./Logo";

export const tabs = [
  { to: "/", label: "Jogos", icon: Gamepad2 },
  { to: "/entrar", label: "Entrar na sala", icon: LogIn },
  { to: "/perfil", label: "Perfil", icon: User },
];

/** Abas da base, só fora dos jogos (dentro deles quem fica na base é o `BottomDock`). No computador viram menu lateral. */
export function TabBar() {
  const { lastRoomID, lastGameType } = useGameStore();
  const lastGame = games.find((game) => game.id === lastGameType);

  return (
    <nav aria-label="Principal" className="sticky bottom-0 z-40 border-t border-border bg-card pb-[max(16px,env(safe-area-inset-bottom))] lg:top-0 lg:order-first lg:flex lg:h-dvh lg:w-[232px] lg:shrink-0 lg:flex-col lg:gap-5 lg:border-t-0 lg:border-r lg:p-4">
      <div className="hidden lg:block">
        <Logo />
      </div>
      <div className="mx-auto flex w-full max-w-[480px] lg:flex-col lg:gap-2">
        {tabs.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              `flex h-[60px] flex-1 flex-col items-center justify-center gap-1 border-t-[3px] text-xs lg:h-[52px] lg:flex-none lg:flex-row lg:justify-start lg:gap-3 lg:rounded-[10px] lg:border-2 lg:px-3.5 lg:text-sm ${
                isActive ? "border-primary text-white lg:bg-background [&_svg]:text-primary" : "border-transparent text-muted-foreground"
              }`
            }>
            <Icon size={22} aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </div>
      {lastRoomID && lastGame && (
        <Link to={`/${lastGame.id}?pin=${lastRoomID}`} className="mt-auto hidden flex-col gap-1.5 rounded-xl border-2 border-accent bg-[#2a2112] p-3.5 lg:flex">
          <span className="text-xs">Sala ativa · {lastGame.short ?? lastGame.title}</span>
          <b className="font-game-pixel text-xl tracking-[.2em]">{lastRoomID}</b>
          <span className="font-game-pixel text-[11px] text-accent">VOLTAR &gt;</span>
        </Link>
      )}
    </nav>
  );
}
