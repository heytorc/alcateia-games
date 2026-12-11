import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type HorizontalScrollProps = {
  /** Nome acessível da lista. */
  label: string;
  /** Quando muda (ex.: item novo no início), a faixa volta ao começo. */
  resetKey?: unknown;
  className?: string;
  /** Itens `<li>`; cada um deve ter largura própria (`shrink-0`). */
  children: ReactNode;
};

/** Faixa de rolagem horizontal com encaixe por item, rolável por toque, roda/trackpad e teclado (setas). */
export function HorizontalScroll({ label, resetKey, className, children }: HorizontalScrollProps) {
  const ref = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: 0, behavior: reduce ? "auto" : "smooth" });
  }, [resetKey]);

  return (
    <ol
      ref={ref}
      aria-label={label}
      tabIndex={0}
      className={cn(
        "flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain scroll-px-1 px-1 pb-2 outline-none [scrollbar-color:#4a34a8_transparent] [scrollbar-width:thin] focus-visible:ring-2 focus-visible:ring-(--neon-cyan) [&>li]:shrink-0 [&>li]:snap-start",
        className,
      )}>
      {children}
    </ol>
  );
}
