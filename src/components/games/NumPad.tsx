import { Delete, Send } from "lucide-react";
import { GameButton } from "@/components/games/GameButton";

type NumPadProps = {
  /** Recebe um dígito ("0" a "9"). */
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onSubmit: () => void;
  /** Bloqueia tudo (chute enviado ou tempo esgotado). */
  disabled?: boolean;
  /** O enviar só libera com algo digitado. */
  canSubmit: boolean;
};

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** Teclado numérico grande para o polegar: 0–9, apagar e enviar. `touch-manipulation` evita o zoom por toque duplo. */
export function NumPad({ onDigit, onBackspace, onSubmit, disabled = false, canSubmit }: NumPadProps) {
  return (
    <div role="group" aria-label="Teclado numérico" className="grid w-full grid-cols-3 gap-2">
      {DIGITS.map((digit) => (
        <GameButton key={digit} variant="special" disabled={disabled} className="min-h-14 min-w-0 px-1 touch-manipulation text-xl" onClick={() => onDigit(digit)}>
          {digit}
        </GameButton>
      ))}
      <GameButton variant="danger" disabled={disabled} aria-label="Apagar" className="min-h-14 min-w-0 px-1 touch-manipulation" onClick={onBackspace}>
        <Delete className="size-6!" />
      </GameButton>
      <GameButton variant="special" disabled={disabled} className="min-h-14 min-w-0 px-1 touch-manipulation text-xl" onClick={() => onDigit("0")}>
        0
      </GameButton>
      <GameButton variant="game" disabled={disabled || !canSubmit} className="min-h-14 min-w-0 px-1 touch-manipulation" onClick={onSubmit}>
        <Send /> Enviar
      </GameButton>
    </div>
  );
}
