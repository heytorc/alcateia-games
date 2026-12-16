/** Tempo restante de uma fase: segundos e barra que esvazia, em vermelho nos últimos 5 s. */
export function TimerBar({ left, total }: { left: number; total: number }) {
  const color = left <= 5 ? "#ff3b3b" : "#00cec9";

  return (
    <div className="flex w-full items-center gap-3">
      <b className="min-w-11 font-game-pixel text-base" style={{ color }}>
        {left}s
      </b>
      <div
        role="progressbar"
        aria-label="Tempo restante"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={left}
        className="h-3 flex-1 overflow-hidden rounded-full border-2"
        style={{ borderColor: color }}>
        <div
          className="h-full transition-[width] duration-500 motion-reduce:transition-none"
          style={{ width: `${Math.min(100, (left / total) * 100)}%`, background: color }}
        />
      </div>
    </div>
  );
}
