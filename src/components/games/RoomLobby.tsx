import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { BottomDock } from "@/components/BottomDock";
import { GameButton } from "@/components/games/GameButton";
import type { PlayerListItem } from "@/components/games/PlayerList";
import { WolfFieldLobby } from "@/components/games/WolfFieldLobby";
import type { GameId } from "@/constants/games";

type RoomLobbyProps = {
  game: GameId;
  pin: string;
  players: PlayerListItem[];
  isHost: boolean;
  /** Botão principal do anfitrião; os demais veem "Aguardando o anfitrião". */
  action: ReactNode;
  /** Resumo das configurações da sala, um item por etiqueta. */
  tags?: string[];
  /** Aviso abaixo da ação (ex.: mínimo de jogadores). */
  hint?: ReactNode;
  /** Controle que todos veem no rodapé, abaixo da ação (ex.: ligar o sensor de agito). */
  extra?: ReactNode;
  children?: ReactNode;
};

/** Lobby padrão de todas as salas: cena dos lobos em largura total, convite (QR, PIN, link), etiquetas e rodapé. */
export function RoomLobby({ game, pin, players, isHost, action, tags, hint, extra, children }: RoomLobbyProps) {
  const [copied, setCopied] = useState(false);
  const joinUrl = `${window.location.origin}${import.meta.env.BASE_URL}${game}?pin=${pin}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* sem permissão da área de transferência: o link continua no QR */
    }
  };

  return (
    <div className="-mt-4 flex w-full flex-1 flex-col items-center gap-3.5 text-center">
      <WolfFieldLobby players={players} room={pin} />
      <div className="flex w-full max-w-[420px] items-center gap-3.5 rounded-xl border-2 border-border bg-card p-3.5 text-left">
        <div className="shrink-0 rounded-lg bg-white p-1.5">
          <QRCodeSVG value={joinUrl} size={92} role="img" aria-label="QR code para entrar na sala" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="text-xs text-muted-foreground">PIN da sala</span>
          <strong className="font-game-pixel text-[28px] leading-none tracking-[.2em]">{pin}</strong>
          <GameButton size="sm" variant="special" onClick={copyLink}>
            {copied ? <Check /> : <Copy />} {copied ? "Copiado!" : "Copiar link"}
          </GameButton>
        </div>
      </div>
      {tags && (
        <ul aria-label="Configurações da sala" className="flex flex-wrap justify-center gap-2">
          {tags.map((tag) => (
            <li key={tag} className="rounded-full border border-border px-3 py-1.5 text-xs">
              {tag}
            </li>
          ))}
        </ul>
      )}
      {children}
      <div aria-hidden="true" className="h-1" />
      <BottomDock>
        {isHost ? (
          action
        ) : (
          <p className="flex min-h-[52px] items-center justify-center rounded-lg border-2 border-dashed border-border px-3 font-game-pixel text-[11px] text-muted-foreground uppercase">
            Aguardando o anfitrião…
          </p>
        )}
        {extra}
        {hint && <small className="text-xs text-muted-foreground">{hint}</small>}
      </BottomDock>
    </div>
  );
}
