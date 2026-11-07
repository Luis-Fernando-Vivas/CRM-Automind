"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { ThemeProvider } from "next-themes";
import { type ReactNode, useState } from "react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/primitives";
import { I18nProvider } from "@/lib/i18n/provider";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 } },
      }),
  );
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange={false}>
      <I18nProvider locale="es">
        <QueryClientProvider client={client}>
          <MotionConfig reducedMotion="user">
            <TooltipProvider>
              {children}
              <Toaster
                position="bottom-right"
                toastOptions={{
                  classNames: {
                    toast: "!bg-surface !border-border !text-fg !shadow-lg !rounded-xl !text-[13px]",
                    description: "!text-fg-muted",
                    actionButton: "!bg-accent !text-accent-fg !rounded-md",
                  },
                }}
              />
            </TooltipProvider>
          </MotionConfig>
        </QueryClientProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
