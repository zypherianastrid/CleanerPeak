import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
  onClear?: () => void;
  containerClassName?: string;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(
  (
    {
      id,
      label,
      hint,
      error,
      leftIcon,
      rightSlot,
      onClear,
      value,
      className,
      containerClassName,
      disabled,
      ...props
    },
    ref,
  ) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const hintId = hint ? `${inputId}-hint` : undefined;
    const errorId = error ? `${inputId}-error` : undefined;
    const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

    const showClear = Boolean(
      onClear && typeof value === "string" && value.length > 0 && !disabled,
    );

    return (
      <div className={cn("flex flex-col gap-1.5", containerClassName)}>
        {label && (
          <label
            htmlFor={inputId}
            className="text-[13px] font-medium text-[var(--cp-text-primary)]"
          >
            {label}
          </label>
        )}
        {hint && !error && (
          <span id={hintId} className="text-xs text-[var(--cp-text-muted)]">
            {hint}
          </span>
        )}
        <div
          className={cn(
            "flex h-10 items-center gap-2 rounded-[10px] border bg-[var(--cp-bg-canvas)] px-3 transition-colors duration-150",
            error
              ? "border-[var(--cp-danger-fg)]"
              : "border-[var(--cp-border-strong)] focus-within:border-[var(--cp-accent)]",
            disabled && "opacity-50 pointer-events-none",
          )}
        >
          {leftIcon && (
            <span className="inline-flex shrink-0 text-[var(--cp-text-muted)]" aria-hidden="true">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            value={value}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(
              "h-full w-full flex-1 bg-transparent text-sm text-[var(--cp-text-primary)] placeholder:text-[var(--cp-text-muted)] focus:outline-none",
              className,
            )}
            {...props}
          />
          {showClear && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear input"
              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--cp-text-muted)] hover:bg-[var(--cp-bg-elevated)] hover:text-[var(--cp-text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          {rightSlot && <span className="inline-flex shrink-0">{rightSlot}</span>}
        </div>
        {error && (
          <span id={errorId} role="alert" className="text-xs text-[var(--cp-danger-fg)]">
            {error}
          </span>
        )}
      </div>
    );
  },
);

TextField.displayName = "TextField";
