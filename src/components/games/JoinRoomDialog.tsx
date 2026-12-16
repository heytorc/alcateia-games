import { InputOTP } from "@/components/ui/input-otp";
import { BottomSheet } from "@/components/BottomSheet";
import { GameButton } from "@/components/games/GameButton";
import { GameDialogFooter } from "@/components/games/GameDialogFooter";

type JoinRoomDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pin: string;
  onPinChange: (pin: string) => void;
  /** Chamado ao confirmar; o diálogo se fecha em seguida. */
  onConfirm: () => void;
};

export function JoinRoomDialog({ open, onOpenChange, pin, onPinChange, onConfirm }: JoinRoomDialogProps) {
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Entrar na sala"
      description="Digite o PIN que o anfitrião mostrou."
      footer={
        <GameDialogFooter>
          <GameButton variant="special" onClick={() => onOpenChange(false)}>
            Cancelar
          </GameButton>
          <GameButton
            variant="game"
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}>
            Entrar
          </GameButton>
        </GameDialogFooter>
      }>
      <div className="flex justify-center py-2">
        <InputOTP maxLength={4} value={pin} onChange={(event) => onPinChange(event.target.value)} />
      </div>
    </BottomSheet>
  );
}
