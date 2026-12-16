import { HorizontalScroll } from "@/components/games/HorizontalScroll";

/** Sorteados da sessão numa faixa só, do mais novo para o mais antigo. */
export function History({ items }: { items: string[] }) {
  return (
    <section className="flex w-full flex-col gap-2">
      <h2 className="font-game-pixel text-xs">Histórico</h2>
      {items.length === 0 ? (
        <p className="h-11 text-[13px] leading-[44px] text-muted-foreground">Nada sorteado ainda.</p>
      ) : (
        <HorizontalScroll label="Itens sorteados" resetKey={items.length}>
          {items.map((item, index) => (
            <li
              key={`${item}-${items.length - index}`}
              className="grid h-11 min-w-11 place-items-center rounded-lg border border-border bg-card px-2.5 font-game-pixel text-sm whitespace-nowrap">
              {item}
            </li>
          ))}
        </HorizontalScroll>
      )}
    </section>
  );
}
