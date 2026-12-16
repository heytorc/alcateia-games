import { Check } from "lucide-react";
import { Side, useHasSide } from "@/components/SidePanel";

/** Uma etiqueta por jogador, verde em quem já fez a sua parte (enviou, votou). */
export function DoneChips({ label, people, done }: { label: string; people: Array<{ id: string; name: string; avatar?: string }>; done: (id: string) => boolean }) {
  const side = useHasSide();

  if (side)
    return (
      <Side slot="info">
        <section data-done aria-label={label} className="flex flex-col gap-2.5">
          <h2 className="flex justify-between font-game-pixel text-xs">
            {label} <span className="text-muted-foreground">{people.filter(({ id }) => done(id)).length} de {people.length}</span>
          </h2>
          <ul className="grid gap-2">
            {people.map(({ id, name, avatar }) => (
              <li key={id} className="flex min-h-11 items-center justify-between gap-2 rounded-md border-2 border-[#3a2a80] bg-muted px-3">
                <span className="min-w-0 truncate">{avatar} {name}</span>
                {done(id) ? <Check size={16} className="text-[#7dffb0]" aria-label="feito" /> : <span className="text-muted-foreground">…</span>}
              </li>
            ))}
          </ul>
        </section>
      </Side>
    );

  return (
    <ul aria-label={label} className="flex flex-wrap justify-center gap-2">
      {people.map(({ id, name }) => (
        <li
          key={id}
          className={`flex items-center gap-1 rounded-full border px-3 py-1 text-xs ${done(id) ? "border-[#2ecc71] text-[#7dffb0]" : "border-[#4a34a8] text-[#9b97b2]"}`}>
          {done(id) && <Check size={12} />}
          {name}
        </li>
      ))}
    </ul>
  );
}
