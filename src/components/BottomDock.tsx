import { useRef, type ReactNode } from "react";
import { Side, useHasSide } from "@/components/SidePanel";
import { useShortcut } from "@/hooks/useShortcut";

/**
 * Rodapé padrão das telas de jogo: a ação principal fica sempre aqui, presa à base e em largura total.
 * O pai precisa ser uma coluna flex de altura mínima de tela (`gameMainClass`).
 * No computador vai para o painel lateral, e Enter (ou Espaço, com `space`) aciona o botão principal.
 */
export function BottomDock({ children, space = false }: { children: ReactNode; space?: boolean }) {
  const side = useHasSide();
  const ref = useRef<HTMLDivElement>(null);

  useShortcut((event) => {
    if (event.ctrlKey || (event.key !== "Enter" && !(space && event.key === " "))) return;
    const button = ref.current?.querySelector<HTMLButtonElement>('[data-role="game"]:not(:disabled), [data-role="warning"]:not(:disabled)');
    button?.click();
    return Boolean(button);
  }, side);

  if (side)
    return (
      <Side slot="actions">
        <div ref={ref} data-space={space || undefined} className="flex w-full flex-col gap-2.5 text-center">
          {children}
        </div>
      </Side>
    );
  return (
    <footer className="full-bleed sticky bottom-0 z-30 mt-auto border-t border-border bg-card ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] pt-3.5 pb-[max(28px,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex w-full max-w-[420px] flex-col gap-2.5 text-center">{children}</div>
    </footer>
  );
}

/** Ocupa o lugar do botão no rodapé quando a vez é de outra pessoa. */
export function DockNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex min-h-[52px] items-center justify-center rounded-lg border-2 border-dashed border-border px-3 font-game-pixel text-[11px] text-muted-foreground uppercase">
      {children}
    </p>
  );
}
