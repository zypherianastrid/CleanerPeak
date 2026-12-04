import { useId } from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";
import { MOTION_SPRING } from "@/lib/motion";

export interface SwitchProps {
  id?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
  description?: string;
  "aria-label"?: string;
  className?: string;
}

export function Switch({
  id,
  checked,
  defaultChecked,
  onCheckedChange,
  disabled = false,
  label,
  description,
  "aria-label": ariaLabel,
  className,
}: SwitchProps) {
  const generatedId = useId();
  const switchId = id ?? generatedId;
  const labelId = `${switchId}-label`;

  const control = (
    <SwitchPrimitive.Root
      id={switchId}
      checked={checked}
      defaultChecked={defaultChecked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={!label ? (ariaLabel ?? "Toggle") : undefined}
      aria-labelledby={label ? labelId : undefined}
      className={cn(
        "group relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200",
        "bg-[var(--cp-switch-off)] data-[state=checked]:bg-[var(--cp-accent)]",
        "disabled:cursor-not-allowed disabled:opacity-50",
        !label && className,
      )}
    >
      <SwitchPrimitive.Thumb asChild>
        <motion.span
          layout
          transition={MOTION_SPRING.switchThumb}
          className={cn(
            "pointer-events-none block h-5 w-5 rounded-full bg-white shadow-sm",
            "group-data-[state=checked]:translate-x-5 group-data-[state=unchecked]:translate-x-0",
            "transition-transform duration-200",
          )}
        />
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  );

  if (!label) {
    return control;
  }

  return (
    <div className={cn("flex items-center justify-between gap-4", className)}>
      <div className="flex flex-col">
        <label
          id={labelId}
          htmlFor={switchId}
          className="text-sm font-medium text-[var(--cp-text-primary)] cursor-pointer select-none"
        >
          {label}
        </label>
        {description && (
          <span className="text-[13px] text-[var(--cp-text-muted)]">{description}</span>
        )}
      </div>
      {control}
    </div>
  );
}
