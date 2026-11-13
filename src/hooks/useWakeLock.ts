import { useEffect } from "react";

/** Mantém a tela acesa enquanto `active` (o celular parado esperando a batata não deve apagar). Sem suporte, não faz nada. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled) void lock.release();
        else sentinel = lock;
      } catch {
        // Recusado (bateria fraca, aba oculta): o jogo segue sem o bloqueio.
      }
    };
    // O navegador solta o bloqueio ao ocultar a aba; pede de novo ao voltar.
    const onVisible = () => {
      if (document.visibilityState === "visible" && (!sentinel || sentinel.released)) void acquire();
    };
    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release();
    };
  }, [active]);
}
