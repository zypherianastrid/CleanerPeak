import { useId } from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { cn } from "@/lib/cn";

export interface SliderProps {
  id?: string;
  value?: number[];
  defaultValue?: number[];
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  label?: string;
  valueText?: string;
  onValueChange?: (value: number[]) => void;
  "aria-label"?: string;
  className?: string;
}

export function Slider({
  id,
  value,
  defaultValue,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  label,
  valueText,
  onValueChange,
  "aria-label": ariaLabel,
  className,
}: SliderProps) {
  const generatedId = useId();
  const sliderId = id ?? generatedId;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {(label || valueText) && (
        <div className="flex items-center justify-between gap-2">
          {label && (
            <label
              htmlFor={sliderId}
              className="text-[13px] font-medium text-[var(--cp-text-primary)]"
            >
              {label}
            </label>
          )}
          {valueText && (
            <span className="text-xs font-semibold text-[var(--cp-accent)] tabular-nums">
              {valueText}
            </span>
          )}
        </div>
      )}
      <SliderPrimitive.Root
        id={sliderId}
        value={value}
        defaultValue={defaultValue}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={onValueChange}
        aria-label={ariaLabel ?? label}
        className={cn(
          "relative flex h-5 w-full touch-none select-none items-center cursor-pointer",
          disabled && "opacity-50 pointer-events-none",
        )}
      >
        <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-[var(--cp-border-subtle)]">
          <SliderPrimitive.Range className="absolute h-full rounded-full bg-[var(--cp-accent)]" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label={ariaLabel ?? label ?? "Slider"}
          className="block h-4 w-4 rounded-full border-2 border-[var(--cp-accent)] bg-[var(--cp-bg-surface)] shadow-sm transition-transform duration-150 hover:scale-110 active:scale-95"
        />
      </SliderPrimitive.Root>
    </div>
  );
}
