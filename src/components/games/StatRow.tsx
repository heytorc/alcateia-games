import type { ReactNode } from "react";

export type Stat = { label: string; value: ReactNode; color?: string };

/** Faixa de status (rodada, tempo, vidas…): o primeiro bloco da partida. */
export function StatRow({ stats }: { stats: Stat[] }) {
  return (
    <dl className="flex w-full gap-2">
      {stats.map(({ label, value, color = "#fff" }) => (
        <div key={label} className="flex h-[58px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[10px] border-2 border-border bg-card">
          <dt className="text-[11px] text-muted-foreground">{label}</dt>
          <dd className="font-game-pixel text-[17px] font-bold" style={{ color }}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
