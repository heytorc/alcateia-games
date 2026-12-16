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
      <div className="flex flex-col gap-3.5 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6">
      {/* os campos vêm do diálogo de perfil, com a margem de lá */}
      <div className="[&>div:first-child]:mt-0">
        <ProfileFields />
        <TransitionPicker />
      </div>
      <div className="flex flex-col gap-3.5">
      <label className={`${rowClass} mt-4 lg:mt-0`}>
        <span>Sons</span>
        <Switch checked={soundEnabled} onChange={setSoundEnabled} />
      </label>
      <a href="https://github.com/heytorc/alcateia-games" target="_blank" rel="noopener noreferrer" className={rowClass}>
        <span>Código no GitHub</span>
        <Github size={18} aria-hidden="true" className="text-secondary" />
      </a>
      </div>
      </div>
    </BrandPage>
  );
}
