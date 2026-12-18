import { ArrowLeft, LogOut, Settings, Volume2, VolumeX, RotateCcw, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { IconButton } from "./IconButton";
import { gameButtonVariants } from "@/components/games/GameButton";
import { RoomPlayers, type RoomInfo } from "@/components/games/RoomPlayers";
import { useGameStore } from "@/lib/store";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BottomSheet } from "@/components/BottomSheet";
import { GameButton } from "@/components/games/GameButton";
import { ProfileDialog } from "@/components/ProfileDialog";

/** Saída da sala: o anfitrião encerra a sala para todos; os demais só saem. Sempre pede confirmação. */
export type RoomLeave = { host: boolean; onConfirm: () => void };

export function GameHeader({ title, subtitle, onSettings, onReset, room, actions, leave }: { title: string; /** Onde a partida está (ex.: "Rodada 3 de 10"); sem ele, o PIN da sala. */ subtitle?: string; onSettings?: () => void; onReset?: () => void; room?: RoomInfo; actions?: ReactNode; leave?: RoomLeave }) {
  const { soundEnabled, setSoundEnabled, profile } = useGameStore();
  const [profileOpen, setProfileOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <TooltipProvider>
      <header className="game-header full-bleed sticky top-0 z-40 mb-4 border-b border-border bg-background/90 pt-[env(safe-area-inset-top)] ps-[env(safe-area-inset-left)] pe-[env(safe-area-inset-right)] backdrop-blur-md">
        <div className="mx-auto flex h-[72px] w-full max-w-[1180px] items-center gap-1.5 px-4 sm:gap-2">
          {leave ? (
            <IconButton label={leave.host ? "Encerrar sala" : "Sair da sala"} onClick={() => setConfirmOpen(true)}>
              <LogOut size={20} />
            </IconButton>
          ) : (
            <Button asChild variant="ghost" size="icon" aria-label="Voltar" className={gameButtonVariants({ variant: "special", size: "icon" })}>
              <Link to="/#jogos">
                <ArrowLeft size={20} />
              </Link>
            </Button>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h1 className="truncate font-game-pixel text-[14px] font-bold text-white">{title}</h1>
            <span className="truncate text-xs text-secondary">{subtitle ?? (room ? `PIN ${room.pin}` : "Alcateia Games")}</span>
          </div>
          {actions}
          {onSettings && (
            <IconButton label="Abrir configurações" onClick={onSettings}>
              <Settings size={20} />
            </IconButton>
          )}
          {onReset && (
            <IconButton label="Resetar sessão" onClick={onReset}>
              <RotateCcw size={20} />
            </IconButton>
          )}
          {room && <RoomPlayers {...room} />}
          {/* sem a navbar, é por aqui que quem ainda não tem nome define o perfil */}
          {!room && !profile.name && (
            <IconButton label="Editar perfil" onClick={() => setProfileOpen(true)}>
              <UserRound size={20} />
            </IconButton>
          )}
          <IconButton label={soundEnabled ? "Desligar sons" : "Ligar sons"} onClick={() => setSoundEnabled(!soundEnabled)}>
            {soundEnabled ? <Volume2 size={20} /> : <VolumeX size={20} />}
          </IconButton>
        </div>
      </header>
      <ProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} />
      {leave && (
        <BottomSheet
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={leave.host ? "Encerrar sala?" : "Sair da sala?"}
          description={
            leave.host
              ? "Você é o anfitrião: a sala será encerrada e todos os jogadores serão desconectados."
              : "Você pode voltar com o mesmo PIN enquanto a sala existir."
          }
          footer={
            <div className="flex flex-col gap-2.5">
              <GameButton
                variant={leave.host ? "danger" : "special"}
                onClick={() => {
                  setConfirmOpen(false);
                  leave.onConfirm();
                }}>
                <LogOut /> {leave.host ? "Encerrar sala" : "Sair da sala"}
              </GameButton>
              <GameButton variant="info" onClick={() => setConfirmOpen(false)}>
                Continuar jogando
              </GameButton>
            </div>
          }>
          {null}
        </BottomSheet>
      )}
    </TooltipProvider>
  );
}
