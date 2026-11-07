"use client";

import { Checkbox as CheckboxPrimitive, DropdownMenu as DM, Popover as PopoverPrimitive, Switch as SwitchPrimitive, Tooltip as TooltipPrimitive } from "radix-ui";
import { Check, Minus } from "lucide-react";
import { type ComponentPropsWithoutRef, type ElementRef, forwardRef, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { cn, initials } from "@/lib/utils";

/* ---------------------------------- Input ---------------------------------- */
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "h-8 w-full rounded-lg border border-border bg-surface px-2.5 text-[13px] text-fg shadow-sm outline-none transition-colors placeholder:text-fg-subtle hover:border-border-strong focus:border-accent focus:ring-2 focus:ring-accent/20 focus-visible:outline-none disabled:opacity-50",
      className,
    )}
    {...props}
  />
));
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "w-full resize-none rounded-lg border border-border bg-surface px-2.5 py-2 text-[13px] text-fg shadow-sm outline-none transition-colors placeholder:text-fg-subtle hover:border-border-strong focus:border-accent focus:ring-2 focus:ring-accent/20 focus-visible:outline-none",
      className,
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

/* ---------------------------------- Badge ---------------------------------- */
export function Badge({ className, color, children, ...props }: HTMLAttributes<HTMLSpanElement> & { color?: string }) {
  return (
    <span
      className={cn("inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-[5px] border border-border bg-surface-2 px-1.5 text-[11px] text-fg-muted", className)}
      style={color ? { backgroundColor: `color-mix(in oklab, ${color} 14%, transparent)`, borderColor: `color-mix(in oklab, ${color} 30%, transparent)`, color: `color-mix(in oklab, ${color} 80%, var(--fg))` } : undefined}
      {...props}
    >
      {children}
    </span>
  );
}

export function Dot({ color, className }: { color: string; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", className)} style={{ backgroundColor: color }} />;
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-surface-2 px-1 font-mono text-[10px] font-medium text-fg-muted", className)}>
      {children}
    </kbd>
  );
}

/* --------------------------------- Avatar ---------------------------------- */
/** Tinta legible sobre un color de fondo: blanco o casi negro, la que dé más contraste (WCAG). */
export function inkOn(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#ffffff";
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const n = parseInt(m[1]!, 16);
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  const withWhite = 1.05 / (L + 0.05);
  const withDark = (L + 0.05) / 0.0627; // #171717
  return withWhite >= withDark ? "#ffffff" : "#171717";
}

export function Avatar({ name, color, size = 22, className }: { name: string; color?: string | null; size?: number; className?: string }) {
  const bg = color ?? "#3f5fc4";
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-medium ring-2 ring-surface", className)}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.4), backgroundColor: bg, color: inkOn(bg) }}
    >
      {initials(name)}
    </span>
  );
}

/* -------------------------------- Skeleton --------------------------------- */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn("relative overflow-hidden rounded-md bg-surface-3", className)}>
      <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.6s_infinite] bg-gradient-to-r from-transparent via-white/40 to-transparent dark:via-white/5" />
    </div>
  );
}

/* -------------------------------- Checkbox --------------------------------- */
export const Checkbox = forwardRef<ElementRef<typeof CheckboxPrimitive.Root>, ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>>(
  ({ className, ...props }, ref) => (
    <CheckboxPrimitive.Root
      ref={ref}
      className={cn(
        "peer inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-border-strong bg-surface transition-colors hover:border-fg-subtle data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="text-accent-fg">
        {props.checked === "indeterminate" ? <Minus className="size-3" strokeWidth={3} /> : <Check className="size-3" strokeWidth={3} />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  ),
);
Checkbox.displayName = "Checkbox";

/* --------------------------------- Switch ---------------------------------- */
export const Switch = forwardRef<ElementRef<typeof SwitchPrimitive.Root>, ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>>(({ className, ...props }, ref) => (
  <SwitchPrimitive.Root
    ref={ref}
    className={cn("inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-surface-3 p-0.5 transition-colors data-[state=checked]:bg-accent", className)}
    {...props}
  >
    <SwitchPrimitive.Thumb className="block size-4 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-4" />
  </SwitchPrimitive.Root>
));
Switch.displayName = "Switch";

/* --------------------------------- Popover --------------------------------- */
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

const floating =
  "z-50 rounded-xl border border-border bg-surface text-fg shadow-lg outline-none";

export const PopoverContent = forwardRef<ElementRef<typeof PopoverPrimitive.Content>, ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>>(
  ({ className, align = "start", sideOffset = 6, ...props }, ref) => (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content ref={ref} align={align} sideOffset={sideOffset} className={cn(floating, "p-1 origin-[var(--radix-popover-content-transform-origin)] animate-pop", className)} {...props} />
    </PopoverPrimitive.Portal>
  ),
);
PopoverContent.displayName = "PopoverContent";

/* ------------------------------ Dropdown menu ------------------------------ */
export const DropdownMenu = DM.Root;
export const DropdownMenuTrigger = DM.Trigger;
export const DropdownMenuSub = DM.Sub;

export const DropdownMenuContent = forwardRef<ElementRef<typeof DM.Content>, ComponentPropsWithoutRef<typeof DM.Content>>(
  ({ className, sideOffset = 6, align = "start", ...props }, ref) => (
    <DM.Portal>
      <DM.Content ref={ref} sideOffset={sideOffset} align={align} className={cn(floating, "min-w-44 p-1 animate-pop", className)} {...props} />
    </DM.Portal>
  ),
);
DropdownMenuContent.displayName = "DropdownMenuContent";

const itemCls =
  "relative flex h-8 cursor-default select-none items-center gap-2 rounded-md px-2 text-[13px] text-fg outline-none data-[disabled]:pointer-events-none data-[highlighted]:bg-surface-2 data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:text-fg-muted";

export const DropdownMenuItem = forwardRef<ElementRef<typeof DM.Item>, ComponentPropsWithoutRef<typeof DM.Item> & { danger?: boolean }>(
  ({ className, danger, ...props }, ref) => <DM.Item ref={ref} className={cn(itemCls, danger && "text-danger [&_svg]:text-danger", className)} {...props} />,
);
DropdownMenuItem.displayName = "DropdownMenuItem";

export const DropdownMenuCheckboxItem = forwardRef<ElementRef<typeof DM.CheckboxItem>, ComponentPropsWithoutRef<typeof DM.CheckboxItem>>(
  ({ className, children, ...props }, ref) => (
    <DM.CheckboxItem ref={ref} className={cn(itemCls, "pl-7", className)} {...props}>
      <span className="absolute left-2 flex size-4 items-center justify-center">
        <DM.ItemIndicator>
          <Check className="size-3.5 !text-accent" strokeWidth={2.5} />
        </DM.ItemIndicator>
      </span>
      {children}
    </DM.CheckboxItem>
  ),
);
DropdownMenuCheckboxItem.displayName = "DropdownMenuCheckboxItem";

export const DropdownMenuSubTrigger = forwardRef<ElementRef<typeof DM.SubTrigger>, ComponentPropsWithoutRef<typeof DM.SubTrigger>>(
  ({ className, ...props }, ref) => <DM.SubTrigger ref={ref} className={cn(itemCls, "data-[state=open]:bg-surface-2", className)} {...props} />,
);
DropdownMenuSubTrigger.displayName = "DropdownMenuSubTrigger";

export const DropdownMenuSubContent = forwardRef<ElementRef<typeof DM.SubContent>, ComponentPropsWithoutRef<typeof DM.SubContent>>(
  ({ className, ...props }, ref) => (
    <DM.Portal>
      <DM.SubContent ref={ref} sideOffset={4} className={cn(floating, "max-h-80 min-w-44 overflow-y-auto p-1 scrollbar-thin animate-pop", className)} {...props} />
    </DM.Portal>
  ),
);
DropdownMenuSubContent.displayName = "DropdownMenuSubContent";

export function DropdownMenuSeparator() {
  return <DM.Separator className="-mx-1 my-1 h-px bg-border" />;
}

export function DropdownMenuLabel({ children }: { children: ReactNode }) {
  return <DM.Label className="px-2 pb-1 pt-2 text-[12px] text-fg-subtle">{children}</DM.Label>;
}

/* --------------------------------- Tooltip --------------------------------- */
export const TooltipProvider = TooltipPrimitive.Provider;

export function Tooltip({ content, children, side = "top", shortcut }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right"; shortcut?: string }) {
  return (
    <TooltipPrimitive.Root delayDuration={350}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          className="z-[60] flex items-center gap-2 rounded-md bg-fg px-2 py-1 text-[12px] text-bg shadow-md animate-pop"
        >
          {content}
          {shortcut && <span className="font-mono text-[10px] opacity-60">{shortcut}</span>}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
