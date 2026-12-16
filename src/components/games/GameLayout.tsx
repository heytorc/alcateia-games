import type { ReactNode } from "react";

import { ConfirmDialog, GameHeader, Shell } from "@/components";
import { BottomDock } from "@/components/BottomDock";
import { gameMainClass } from "@/components/games/room-styles";

export function GameLayout({
  title,
  subtitle,
  action,
  children,
  settings,
  onSettings,
  onReset,
  resetOpen,
  setResetOpen,
}: {
  title: string;
  subtitle: string;
  /** Ação principal, presa ao rodapé. */
  action: ReactNode;
  children: ReactNode;
  settings?: ReactNode;
  onSettings?: () => void;
  onReset: () => void;
  resetOpen: boolean;
  setResetOpen: (open: boolean) => void;
}) {
  return (
    <Shell>
      <main className={gameMainClass}>
        <GameHeader title={title} subtitle={subtitle} onSettings={onSettings} onReset={() => setResetOpen(true)} />
        <div className="mb-4 flex w-full flex-1 flex-col gap-3.5">{children}</div>
        <BottomDock space>{action}</BottomDock>
        {settings}
        <ConfirmDialog
          open={resetOpen}
          title="Resetar sessão?"
          description="Todo o histórico desta rodada será apagado. Suas configurações continuam salvas."
          onClose={() => setResetOpen(false)}
          onConfirm={() => {
            onReset();
            setResetOpen(false);
          }}
        />
      </main>
    </Shell>
  );
}
