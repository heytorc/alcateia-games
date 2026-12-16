import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { GameButton } from "@/components/games/GameButton";

/** "Compartilhar resultado": usa o menu do aparelho e, sem ele, copia o texto com o link. */
export function ShareButton({ title, text, url }: { title: string; text: string; url: string }) {
  const [copied, setCopied] = useState(false);

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title, text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      /* compartilhamento cancelado */
    }
  };

  return (
    <GameButton variant="info" onClick={share}>
      {copied ? <Check /> : <Share2 />} {copied ? "Copiado!" : "Compartilhar resultado"}
    </GameButton>
  );
}
