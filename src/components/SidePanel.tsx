import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Largura a partir da qual vale o layout de computador (o mesmo `lg` do Tailwind). */
export const DESKTOP_QUERY = "(min-width: 1024px)";

/** `invite`: convite do lobby; `info`: jogadores, salas, histórico; `actions`: o que no celular fica no rodapé. */
type Slot = "invite" | "info" | "actions";

const SideContext = createContext<Partial<Record<Slot, HTMLElement | null>> | null>(null);

/** Há painel lateral nesta tela? */
export const useHasSide = () => useContext(SideContext) !== null;

/** Leva o conteúdo para o painel lateral; sem painel (celular), ele fica onde está. */
export function Side({ slot, children }: { slot: Slot; children: ReactNode }) {
  const slots = useContext(SideContext);
  if (!slots) return <>{children}</>;
  const target = slots[slot];
  return target ? createPortal(children, target) : null;
}

/** Envolve a tela de jogo e, no computador, desenha o painel fixo à direita. */
export function SideProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [invite, setInvite] = useState<HTMLElement | null>(null);
  const [info, setInfo] = useState<HTMLElement | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);

  return (
    <SideContext.Provider value={enabled ? { invite, info, actions } : null}>
      {children}
      {enabled && (
        <aside aria-label="Painel da partida" className="side-panel">
          <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-5">
            <div ref={setInvite} className="flex flex-col gap-3.5 empty:hidden" />
            <div ref={setInfo} className="side-info flex flex-col gap-3.5" />
          </div>
          <div ref={setActions} className="side-actions shrink-0 border-t border-border p-5 empty:hidden" />
        </aside>
      )}
    </SideContext.Provider>
  );
}
