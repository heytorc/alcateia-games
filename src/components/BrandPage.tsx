import type { ReactNode } from "react";
import { Logo } from "./Logo";
import { Shell } from "./Shell";

/** Página das abas fora da Home: marca no topo e título (no computador a marca está no menu lateral). */
export function BrandPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Shell>
      <main className="mx-auto flex w-full max-w-[480px] flex-col gap-3.5 px-4 pb-6 lg:max-w-[980px] lg:px-8 lg:pt-6">
        <div className="flex h-16 items-center pt-[env(safe-area-inset-top)] lg:hidden">
          <Logo />
        </div>
        <h1 className="font-game-pixel text-[22px] font-bold text-white">{title}</h1>
        {children}
      </main>
    </Shell>
  );
}
