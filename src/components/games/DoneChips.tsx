import { Check } from "lucide-react";

/** Uma etiqueta por jogador, verde em quem já fez a sua parte (enviou, votou). */
export function DoneChips({ label, people, done }: { label: string; people: Array<{ id: string; name: string }>; done: (id: string) => boolean }) {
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
