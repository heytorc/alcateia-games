import { Github } from "lucide-react";

import { BrandPage } from "@/components/BrandPage";
import { ProfileFields } from "@/components/ProfileFields";
import { Switch } from "@/components/Switch";
import { TransitionPicker } from "@/components/TransitionPicker";
import { useGameStore } from "@/lib/store";

const rowClass = "flex min-h-14 items-center justify-between gap-3 rounded-[10px] border border-border bg-card px-3.5";

export function ProfilePage() {
  const { soundEnabled, setSoundEnabled } = useGameStore();

  return (
    <BrandPage title="Seu perfil">
      {/* os campos vêm do diálogo de perfil, com a margem de lá */}
      <div className="[&>div:first-child]:mt-0">
        <ProfileFields />
        <TransitionPicker />
      </div>
      <label className={`${rowClass} mt-4`}>
        <span>Sons</span>
        <Switch checked={soundEnabled} onChange={setSoundEnabled} />
      </label>
      <a href="https://github.com/heytorc/alcateia-games" target="_blank" rel="noopener noreferrer" className={rowClass}>
        <span>Código no GitHub</span>
        <Github size={18} aria-hidden="true" className="text-secondary" />
      </a>
    </BrandPage>
  );
}
