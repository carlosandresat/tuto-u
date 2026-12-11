import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Botón de selección única (días, horas, duraciones, lugares): se marca con
 * `aria-pressed` para que el lector de pantalla anuncie cuál está elegido.
 */
export const ChoiceButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { selected: boolean }
>(({ selected, className, type = "button", ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    aria-pressed={selected}
    className={cn(
      "min-h-11 rounded-md border text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      "disabled:cursor-not-allowed disabled:border-dashed disabled:bg-muted/40 disabled:text-muted-foreground",
      selected
        ? "border-primary bg-primary text-primary-foreground"
        : "border-input bg-background hover:bg-accent hover:text-accent-foreground",
      className
    )}
    {...props}
  />
));
ChoiceButton.displayName = "ChoiceButton";
