import { TooltipProvider } from "@/components/ui/tooltip";
import { useLocation } from "react-router-dom";
import { TabBar } from "./TabBar";
import { games } from "@/constants/games";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { DESKTOP_QUERY, SideProvider } from "./SidePanel";

export function Shell({ children, tabs = true }: { children: React.ReactNode; tabs?: boolean }) {
  const location = useLocation();
  const current = games.find((game) => location.pathname === `/${game.id}`);

  const desktop = useMediaQuery(DESKTOP_QUERY);
  // telas de erro passam `tabs={false}` e ficam sem painel
  const side = desktop && tabs && Boolean(current);

  return (
    <TooltipProvider>
      {/* Cor do jogo da rota atual: os <Card> herdam via --game-c. */}
      <div
        data-with-panel={side || undefined}
        className={`neon-grid scanlines flex min-h-dvh flex-col overflow-x-clip bg-background pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] ${tabs && !current ? "lg:flex-row" : ""}`}
        style={current ? ({ "--game-c": current.color } as React.CSSProperties) : undefined}>
        <div className="min-w-0 flex-1">
          <SideProvider enabled={side}>{children}</SideProvider>
        </div>
        {/* nas telas de jogo o topo é o `GameHeader` e a base é o `BottomDock` */}
        {tabs && !current && <TabBar />}
      </div>
    </TooltipProvider>
  );
}
