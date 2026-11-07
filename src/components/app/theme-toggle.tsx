"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n/provider";

/** Cambia el tema con una transición suave de colores (clase temporal en <html>). */
export function useToggleTheme() {
  const { resolvedTheme, setTheme } = useTheme();
  return () => {
    const root = document.documentElement;
    root.classList.add("theme-transition");
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
    window.setTimeout(() => root.classList.remove("theme-transition"), 320);
  };
}

export function ThemeToggle() {
  const t = useT();
  const { resolvedTheme } = useTheme();
  const toggle = useToggleTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === "dark";

  return (
    <Tooltip content={t("common.theme")} shortcut="T">
      <Button variant="ghost" size="icon-sm" onClick={toggle} aria-label={t("common.theme")}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={dark ? "moon" : "sun"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="flex"
          >
            {dark ? <Moon /> : <Sun />}
          </motion.span>
        </AnimatePresence>
      </Button>
    </Tooltip>
  );
}
