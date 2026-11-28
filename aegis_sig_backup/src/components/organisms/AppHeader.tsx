
"use client";

import { useEffect, useState } from "react";
import {
  Menu,
  Moon,
  Sun,
} from "lucide-react";

interface AppHeaderProps {
  onMenuClick?: () => void;
}

export function AppHeader({ onMenuClick }: AppHeaderProps) {
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const savedTheme = localStorage.getItem("aegissig-theme");

    const currentTheme =
      savedTheme === "dark" || savedTheme === "light"
        ? savedTheme
        : document.documentElement.dataset.theme === "dark"
          ? "dark"
          : "light";

    setTheme(currentTheme);
    document.documentElement.dataset.theme = currentTheme;
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === "light" ? "dark" : "light";

    document.documentElement.dataset.theme = nextTheme;
    localStorage.setItem("aegissig-theme", nextTheme);

    setTheme(nextTheme);
  };

  return (
    <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between border-b border-border-subtle bg-background px-5 md:px-8">
      {/* Left */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open navigation"
          className="rounded-md p-2 text-foreground-secondary transition-colors hover:bg-surface-active lg:hidden"
        >
          <Menu size={20} />
        </button>

        <div className="flex flex-col">
          <span className="text-sm font-semibold text-foreground">
            AegisSig Console
          </span>
          <span className="hidden text-[10px] text-foreground-muted sm:block">
            Solana Security Infrastructure
          </span>
        </div>
      </div>

      {/* Right */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            theme === "light"
              ? "Switch to dark mode"
              : "Switch to light mode"
          }
          title={
            theme === "light"
              ? "Switch to dark mode"
              : "Switch to light mode"
          }
          className="flex h-9 w-9 items-center justify-center rounded-md border border-border-subtle text-foreground-secondary transition-colors hover:bg-surface-active hover:text-foreground"
        >
          {theme === "light" ? (
            <Moon size={17} strokeWidth={1.8} />
          ) : (
            <Sun size={17} strokeWidth={1.8} />
          )}
        </button>
      </div>
    </header>
  );
}
