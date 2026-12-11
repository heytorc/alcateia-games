import { useCallback, useEffect, useRef, useState } from "react";
import { isShake, shakeMagnitude } from "@/lib/batata-rules";

type MotionPermission = "granted" | "denied" | "prompt";
type MotionEventWithPermission = typeof DeviceMotionEvent & { requestPermission?: () => Promise<"granted" | "denied"> };

const hasMotion = () => typeof window !== "undefined" && "DeviceMotionEvent" in window;
/** O Safari do iOS só libera o sensor depois de `requestPermission()`, chamado a partir de um toque. */
const needsPermission = () =>
  hasMotion() && typeof (DeviceMotionEvent as MotionEventWithPermission).requestPermission === "function";

/**
 * Chama `onShake` quando o aparelho é agitado (`enabled` ligado e sensor liberado).
 * `needsPermission` indica que falta pedir acesso ao sensor (iOS); `requestPermission` deve sair de um toque.
 * Sem sensor ou sem permissão, `supported` fica falso e o jogo precisa oferecer um botão alternativo.
 */
export function useShake(onShake: () => void, enabled: boolean) {
  const [permission, setPermission] = useState<MotionPermission>(() => (needsPermission() ? "prompt" : "granted"));
  /** Só vira verdadeiro quando o aparelho entrega leituras reais (no http do iOS e no desktop elas nunca chegam). */
  const [receiving, setReceiving] = useState(false);
  const onShakeRef = useRef(onShake);
  onShakeRef.current = onShake;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const lastShakeAt = useRef(Number.NEGATIVE_INFINITY);

  const requestPermission = useCallback(async () => {
    if (!needsPermission()) return;
    try {
      const result = await (DeviceMotionEvent as MotionEventWithPermission).requestPermission?.();
      setPermission(result === "granted" ? "granted" : "denied");
    } catch {
      setPermission("denied");
    }
  }, []);

  // A escuta fica ligada assim que o sensor é liberado, para saber se ele funciona antes de a batata chegar.
  useEffect(() => {
    if (permission !== "granted" || !hasMotion()) return;
    const onMotion = (event: DeviceMotionEvent) => {
      const accel = event.accelerationIncludingGravity;
      if (!accel || accel.x === null || accel.y === null || accel.z === null) return;
      setReceiving(true);
      if (!enabledRef.current) return;
      const now = performance.now();
      if (!isShake(shakeMagnitude(accel.x, accel.y, accel.z), now, lastShakeAt.current)) return;
      lastShakeAt.current = now;
      onShakeRef.current();
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [permission]);

  return {
    supported: receiving,
    /** O iOS só libera o sensor em HTTPS (ou localhost); em http pela rede local ele não responde. */
    insecure: typeof window !== "undefined" && !window.isSecureContext,
    needsPermission: needsPermission() && permission === "prompt",
    denied: permission === "denied",
    requestPermission,
  };
}
