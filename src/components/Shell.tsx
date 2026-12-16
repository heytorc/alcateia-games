import { TooltipProvider } from "@/components/ui/tooltip";
import { useLocation } from "react-router-dom";
import { TabBar } from "./TabBar";
import { games } from "@/constants/games";

export function Shell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const current = games.find((game) => location.pathname === `/${game.id}`);

  return (
    <TooltipProvider>
      {/* Cor do jogo da rota atual: os <Card> herdam via --game-c. */}
      <div
        className="neon-grid scanlines flex min-h-dvh flex-col overflow-x-clip bg-background pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]"
        style={current ? ({ "--game-c": current.color } as React.CSSProperties) : undefined}>
        <div className="flex-1">{children}</div>
        {/* nas telas de jogo o topo é o `GameHeader` e a base é o `BottomDock` */}
        {!current && <TabBar />}
      </div>
    </TooltipProvider>
  );
}
