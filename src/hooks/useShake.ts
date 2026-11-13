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
  const onShakeRef = useRef(onShake);
  onShakeRef.current = onShake;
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

  useEffect(() => {
    if (!enabled || permission !== "granted" || !hasMotion()) return;
    const onMotion = (event: DeviceMotionEvent) => {
      const accel = event.accelerationIncludingGravity;
      if (!accel || accel.x === null || accel.y === null || accel.z === null) return;
      const now = performance.now();
      if (!isShake(shakeMagnitude(accel.x, accel.y, accel.z), now, lastShakeAt.current)) return;
      lastShakeAt.current = now;
      onShakeRef.current();
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [enabled, permission]);

  return {
    supported: hasMotion() && permission === "granted",
    needsPermission: needsPermission() && permission === "prompt",
    denied: permission === "denied",
    requestPermission,
  };
}
