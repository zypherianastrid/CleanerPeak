import { useId } from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  id?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  "aria-label"?: string;
  className?: string;
}

export function Select({
  id,
  value,
  defaultValue,
  onValueChange,
  options,
  placeholder = "Select…",
  label,
  disabled = false,
  "aria-label": ariaLabel,
  className,
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  return (
    <div className={cn("inline-flex flex-col gap-1.5", className)}>
      {label && (
        <label htmlFor={selectId} className="text-[13px] font-medium text-[var(--cp-text-primary)]">
          {label}
        </label>
      )}
      <SelectPrimitive.Root
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        disabled={disabled}
      >
        <SelectPrimitive.Trigger
          id={selectId}
          aria-label={!label ? (ariaLabel ?? placeholder) : undefined}
          className={cn(
            "inline-flex h-[38px] min-w-[140px] items-center justify-between gap-2 rounded-[10px] border border-[var(--cp-border-strong)] bg-[var(--cp-bg-surface)] px-3.5 text-[13px] font-medium text-[var(--cp-text-primary)] cursor-pointer",
            "transition-colors duration-150 hover:bg-[var(--cp-bg-elevated)]",
            "disabled:opacity-50 disabled:pointer-events-none",
          )}
        >
          <SelectPrimitive.Value placeholder={placeholder} />
          <SelectPrimitive.Icon asChild>
            <ChevronDown className="h-4 w-4 text-[var(--cp-text-muted)]" aria-hidden="true" />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>

        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={6}
            className="z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[12px] border border-[var(--cp-border-strong)] bg-[var(--cp-bg-surface)] p-1 shadow-[var(--cp-shadow-md)]"
          >
            <SelectPrimitive.Viewport>
              {options.map((option) => (
                <SelectPrimitive.Item
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  className={cn(
                    "relative flex h-9 select-none items-center justify-between gap-3 rounded-[8px] px-3 text-[13px] font-medium text-[var(--cp-text-primary)] cursor-pointer outline-none transition-colors duration-100",
                    "data-[highlighted]:bg-[var(--cp-bg-elevated)]",
                    "data-[state=checked]:text-[var(--cp-accent)]",
                    "data-[disabled]:opacity-40 data-[disabled]:pointer-events-none",
                  )}
                >
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator>
                    <Check className="h-3.5 w-3.5 text-[var(--cp-accent)]" aria-hidden="true" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
    </div>
  );
}
