import { useEffect, useRef } from "react";

/**
 * Atalho de teclado da tela (computador). O `handler` devolve `true` quando usou a tecla.
 * Não age dentro de campos de texto, com uma folha aberta ou com a tecla presa.
 */
export function useShortcut(handler: (event: KeyboardEvent) => boolean | void, enabled = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.metaKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (document.querySelector("[role=dialog]")) return;
      // um botão ou link focado já responde a Enter e Espaço sozinho
      if ((event.key === "Enter" || event.key === " ") && target?.closest("button, a, [tabindex]")) return;
      if (ref.current(event)) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

/** Teclas 1–9 escolhem o item correspondente de uma lista de votos. */
export function DigitKeys({ onPick }: { onPick: (index: number) => void }) {
  useShortcut((event) => {
    if (event.ctrlKey || !/^[1-9]$/.test(event.key)) return;
    onPick(Number(event.key) - 1);
    return true;
  });
  return null;
}
