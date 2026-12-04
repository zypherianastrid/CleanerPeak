import { useId } from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Check, Minus } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";
import { MOTION_SPRING } from "@/lib/motion";

export interface CheckboxProps {
  id?: string;
  checked?: boolean | "indeterminate";
  defaultChecked?: boolean | "indeterminate";
  onCheckedChange?: (checked: boolean | "indeterminate") => void;
  disabled?: boolean;
  label?: string;
  description?: string;
  "aria-label"?: string;
  className?: string;
}

export function Checkbox({
  id,
  checked,
  defaultChecked,
  onCheckedChange,
  disabled = false,
  label,
  description,
  "aria-label": ariaLabel,
  className,
}: CheckboxProps) {
  const generatedId = useId();
  const checkboxId = id ?? generatedId;
  const labelId = `${checkboxId}-label`;

  const box = (
    <CheckboxPrimitive.Root
      id={checkboxId}
      checked={checked}
      defaultChecked={defaultChecked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={!label ? (ariaLabel ?? "Select item") : undefined}
      aria-labelledby={label ? labelId : undefined}
      className={cn(
        "peer inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-[6px] border transition-colors duration-150 cursor-pointer",
        "border-[var(--cp-border-strong)] bg-[var(--cp-bg-canvas)]",
        "hover:border-[var(--cp-accent)]",
        "data-[state=checked]:border-[var(--cp-accent)] data-[state=checked]:bg-[var(--cp-accent)]",
        "data-[state=indeterminate]:border-[var(--cp-accent)] data-[state=indeterminate]:bg-[var(--cp-accent)]",
        "disabled:cursor-not-allowed disabled:opacity-50",
        !label && className,
      )}
    >
      <CheckboxPrimitive.Indicator asChild>
        <motion.span
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={MOTION_SPRING.snappy}
          className="inline-flex items-center justify-center text-[var(--cp-accent-fg)]"
        >
          {checked === "indeterminate" ? (
            <Minus className="h-3.5 w-3.5 stroke-[2.8]" aria-hidden="true" />
          ) : (
            <Check className="h-3.5 w-3.5 stroke-[2.8]" aria-hidden="true" />
          )}
        </motion.span>
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );

  if (!label) {
    return box;
  }

  return (
    <div className={cn("inline-flex items-start gap-3", className)}>
      <div className="pt-0.5">{box}</div>
      <div className="flex flex-col">
        <label
          id={labelId}
          htmlFor={checkboxId}
          className="text-sm font-medium text-[var(--cp-text-primary)] cursor-pointer select-none"
        >
          {label}
        </label>
        {description && <span className="text-xs text-[var(--cp-text-muted)]">{description}</span>}
      </div>
    </div>
  );
}
