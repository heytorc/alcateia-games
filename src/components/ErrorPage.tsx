import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Shell } from "@/components/Shell";
import { BottomDock } from "@/components/BottomDock";
import { GameHeader } from "@/components/GameHeader";
import { gameMainClass } from "@/components/games/room-styles";
import { GameButton } from "@/components/games/GameButton";

export type ErrorKind = "404" | "500" | "offline" | "sala" | "multiplayer";

type ErrorAction = {
  label: string;
  variant: "game" | "info" | "special";
  /** Rota interna; sem `to`, o botão chama `onClick`. */
  to?: string;
  onClick?: () => void;
};

type ErrorPageProps = {
  kind: ErrorKind;
  /** PIN exibido em `sala`. */
  pin?: string;
  /** Texto técnico exibido em `500`. */
  detail?: string;
  /** Substitui os botões padrão do tipo. */
  actions?: ErrorAction[];
  /** Sobrescreve o texto padrão. */
  children?: ReactNode;
};

const reload = () => window.location.reload();

const pages: Record<ErrorKind, { header: string; wolf: string; title: string; text: string; actions: ErrorAction[] }> = {
  "404": {
    header: "404",
    wolf: "howling",
    title: "Essa trilha não existe",
    text: "O endereço pode ter mudado.",
    actions: [{ label: "Voltar ao início", variant: "game", to: "/" }],
  },
  "500": {
    header: "Erro",
    wolf: "growling",
    title: "Algo quebrou por aqui",
    text: "Tente de novo; se continuar, volte ao início.",
    actions: [
      { label: "Tentar de novo", variant: "game", onClick: reload },
      { label: "Voltar ao início", variant: "special", to: "/" },
    ],
  },
  offline: {
    header: "Sem conexão",
    wolf: "resting",
    title: "Você está offline",
    text: "As salas precisam de internet. Os jogos de um aparelho continuam funcionando.",
    actions: [
      { label: "Tentar de novo", variant: "game", onClick: reload },
      { label: "Jogos de um aparelho", variant: "info", to: "/#jogos" },
    ],
  },
  sala: {
    header: "Sala",
    wolf: "alert",
    title: "Sala encerrada",
    text: "O anfitrião encerrou a sala ou o PIN está errado. Crie outra ou entre com um novo PIN.",
    actions: [
      { label: "Voltar às salas", variant: "game", onClick: reload },
      { label: "Ver jogos", variant: "special", to: "/" },
    ],
  },
  multiplayer: {
    header: "Salas online",
    wolf: "sleeping",
    title: "Salas fora do ar",
    text: "Não conseguimos falar com o servidor agora. Os jogos de um aparelho seguem disponíveis.",
    actions: [
      { label: "Tentar de novo", variant: "game", onClick: reload },
      { label: "Jogos de um aparelho", variant: "info", to: "/#jogos" },
    ],
  },
};

/** Tela de erro: barra do topo, lobo no centro e botões no rodapé. Textos por tipo; os botões podem ser trocados via `actions`. */
export function ErrorPage({ kind, pin, detail, actions, children }: ErrorPageProps) {
  const page = pages[kind];
  const buttons = actions ?? page.actions;

  return (
    <Shell tabs={false}>
      <main className={gameMainClass}>
        <GameHeader title={page.header} subtitle={pin ? `PIN ${pin}` : "Ops"} />
        <section role="alert" className="mx-auto mb-4 flex w-full max-w-[420px] flex-1 flex-col items-center justify-center gap-4 text-center">
          <img
            src={`${import.meta.env.BASE_URL}wolves/${page.wolf}.gif`}
            alt=""
            draggable={false}
            className="size-36 object-contain [image-rendering:pixelated] motion-reduce:hidden"
          />
          <h2 className="font-game-pixel text-xl leading-snug">{page.title}</h2>
          <p className="text-sm leading-[1.6] text-muted-foreground">{children ?? page.text}</p>
          {detail && (
            <div className="w-full rounded-md border border-dashed border-border bg-card px-3 py-2.5 text-left text-xs break-words text-muted-foreground">
              <strong className="font-normal text-brand-gold">Detalhes técnicos</strong>
              <br />
              {detail}
            </div>
          )}
        </section>
        <BottomDock>
          {buttons.map((action) =>
            action.to ? (
              <GameButton key={action.label} variant={action.variant} asChild>
                <Link to={action.to}>{action.label}</Link>
              </GameButton>
            ) : (
              <GameButton key={action.label} variant={action.variant} onClick={action.onClick}>
                {action.label}
              </GameButton>
            ),
          )}
        </BottomDock>
      </main>
    </Shell>
  );
}
