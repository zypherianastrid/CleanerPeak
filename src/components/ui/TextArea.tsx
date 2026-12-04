import { forwardRef, useId, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  containerClassName?: string;
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(
  (
    { id, label, hint, error, className, containerClassName, disabled, rows = 3, ...props },
    ref,
  ) => {
    const generatedId = useId();
    const areaId = id ?? generatedId;
    const hintId = hint ? `${areaId}-hint` : undefined;
    const errorId = error ? `${areaId}-error` : undefined;
    const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

    return (
      <div className={cn("flex flex-col gap-1.5", containerClassName)}>
        {label && (
          <label htmlFor={areaId} className="text-[13px] font-medium text-[var(--cp-text-primary)]">
            {label}
          </label>
        )}
        {hint && !error && (
          <span id={hintId} className="text-xs text-[var(--cp-text-muted)]">
            {hint}
          </span>
        )}
        <textarea
          ref={ref}
          id={areaId}
          rows={rows}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            "w-full resize-y rounded-[10px] border bg-[var(--cp-bg-canvas)] px-3 py-2.5 text-sm text-[var(--cp-text-primary)] placeholder:text-[var(--cp-text-muted)] transition-colors duration-150 focus:outline-none",
            error
              ? "border-[var(--cp-danger-fg)]"
              : "border-[var(--cp-border-strong)] focus:border-[var(--cp-accent)]",
            disabled && "opacity-50 pointer-events-none",
            className,
          )}
          {...props}
        />
        {error && (
          <span id={errorId} role="alert" className="text-xs text-[var(--cp-danger-fg)]">
            {error}
          </span>
        )}
      </div>
    );
  },
);

TextArea.displayName = "TextArea";
