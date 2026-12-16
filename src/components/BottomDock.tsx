import type { ReactNode } from "react";

/**
 * Rodapé padrão das telas de jogo: a ação principal fica sempre aqui, presa à base e em largura total.
 * O pai precisa ser uma coluna flex de altura mínima de tela (`gameMainClass`).
 */
export function BottomDock({ children }: { children: ReactNode }) {
  return (
    <footer className="full-bleed sticky bottom-0 z-30 mt-auto border-t border-border bg-card px-4 pt-3.5 pb-[max(28px,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex w-full max-w-[420px] flex-col gap-2.5 text-center">{children}</div>
    </footer>
  );
}
