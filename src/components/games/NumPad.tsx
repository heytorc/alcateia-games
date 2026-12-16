import { Delete, Send } from "lucide-react";
import { GameButton } from "@/components/games/GameButton";
import { useShortcut } from "@/hooks/useShortcut";

type NumPadProps = {
  /** Recebe um dígito ("0" a "9"). */
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onSubmit: () => void;
  /** Bloqueia tudo (chute enviado ou tempo esgotado). */
  disabled?: boolean;
  /** O enviar só libera com algo digitado. */
  canSubmit: boolean;
  /** Dígitos já tentados e errados: a tecla aparece riscada (continua clicável). */
  struck?: ReadonlySet<string>;
};

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** Teclado numérico grande para o polegar: 0–9, apagar e enviar. `touch-manipulation` evita o zoom por toque duplo. */
export function NumPad({ onDigit, onBackspace, onSubmit, disabled = false, canSubmit, struck }: NumPadProps) {
  // Teclado físico: dígitos, apagar e Enter.
  useShortcut((event) => {
    if (event.ctrlKey) return;
    if (/^\d$/.test(event.key)) onDigit(event.key);
    else if (event.key === "Backspace") onBackspace();
    else if (event.key === "Enter" && canSubmit) onSubmit();
    else return;
    return true;
  }, !disabled);

  const digitKey = (digit: string) => (
    <GameButton
      key={digit}
      variant="special"
      disabled={disabled}
      aria-label={struck?.has(digit) ? `${digit}, já tentado nesta posição` : undefined}
      className={`relative min-h-14 min-w-0 px-1 touch-manipulation text-xl ${
        struck?.has(digit)
          ? "text-white/50 after:pointer-events-none after:absolute after:top-1/2 after:left-1/2 after:h-0.5 after:w-9 after:-translate-x-1/2 after:-translate-y-1/2 after:-rotate-[30deg] after:rounded-full after:bg-[#ff4552] after:shadow-[0_0_6px_#ff4552]"
          : ""
      }`}
      onClick={() => onDigit(digit)}>
      {digit}
    </GameButton>
  );

  return (
    <div role="group" aria-label="Teclado numérico" className="grid w-full grid-cols-3 gap-2">
      {DIGITS.map(digitKey)}
      <GameButton variant="danger" disabled={disabled} aria-label="Apagar" className="min-h-14 min-w-0 px-1 touch-manipulation" onClick={onBackspace}>
        <Delete className="size-6!" />
      </GameButton>
      {digitKey("0")}
      <GameButton variant="game" disabled={disabled || !canSubmit} className="min-h-14 min-w-0 px-1 touch-manipulation" onClick={onSubmit}>
        <Send /> Enviar
      </GameButton>
    </div>
  );
}
