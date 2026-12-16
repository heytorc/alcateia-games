import { Gamepad2, LogIn, User } from "lucide-react";
import { NavLink } from "react-router-dom";

export const tabs = [
  { to: "/", label: "Jogos", icon: Gamepad2 },
  { to: "/entrar", label: "Entrar na sala", icon: LogIn },
  { to: "/perfil", label: "Perfil", icon: User },
];

/** Abas da base, só fora dos jogos (dentro deles quem fica na base é o `BottomDock`). */
export function TabBar() {
  return (
    <nav aria-label="Principal" className="sticky bottom-0 z-40 border-t border-border bg-card pb-[max(16px,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-[480px]">
        {tabs.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              `flex h-[60px] flex-1 flex-col items-center justify-center gap-1 border-t-[3px] text-xs ${
                isActive ? "border-primary text-white [&_svg]:text-primary" : "border-transparent text-muted-foreground"
              }`
            }>
            <Icon size={22} aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
