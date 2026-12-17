import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  Loader2,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/utils/cn";
import type { Health, Person, RiskSeverity } from "@/types";

/* ---------------- buttons ---------------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
type ButtonSize = "xs" | "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  loading?: boolean;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    "bg-[#6f63ed] text-white border border-[#8d83f6]/60 shadow-[0_1px_0_rgba(255,255,255,.14)_inset,0_8px_20px_-12px_rgba(111,99,237,.9)] hover:bg-[#7b6ff3] active:bg-[#6659e0]",
  secondary:
    "bg-surface-2 text-ink-soft border border-line-strong hover:bg-surface-3 hover:text-ink active:bg-surface-2",
  ghost: "bg-transparent text-muted border border-transparent hover:bg-surface-2 hover:text-ink",
  subtle: "bg-violet/10 text-violet-bright border border-violet/25 hover:bg-violet/15",
  danger: "bg-rose/10 text-rose border border-rose/25 hover:bg-rose/15",
};

const buttonSizes: Record<ButtonSize, string> = {
  xs: "h-7 px-2.5 text-[11px] gap-1.5 rounded-md",
  sm: "h-8 px-3 text-[12px] gap-1.5 rounded-lg",
  md: "h-9 px-3.5 text-[12.5px] gap-2 rounded-lg",
  lg: "h-10 px-4 text-[13px] gap-2 rounded-lg",
};

export function Button({
  className,
  variant = "secondary",
  size = "md",
  leadingIcon,
  trailingIcon,
  loading,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : leadingIcon}
      {children}
      {trailingIcon}
    </button>
  );
}

export function IconButton({
  label,
  className,
  children,
  active,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-lg border border-transparent text-muted transition-colors hover:bg-surface-2 hover:text-ink",
        active && "border-line bg-surface-2 text-ink",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ---------------- surfaces ---------------- */

export function Card({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("card", className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionHeading({
  title,
  description,
  action,
  icon: Icon,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="flex min-w-0 items-start gap-2.5">
        {Icon && (
          <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2/70 text-muted">
            <Icon className="size-3.5" strokeWidth={1.8} />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* ---------------- badges ---------------- */

type BadgeTone = "neutral" | "violet" | "blue" | "green" | "amber" | "rose" | "teal";
const badgeTones: Record<BadgeTone, string> = {
  neutral: "border-line-strong bg-surface-2 text-muted",
  violet: "border-violet/25 bg-violet/10 text-violet-bright",
  blue: "border-blue/25 bg-blue/10 text-blue",
  green: "border-green/25 bg-green/10 text-green",
  amber: "border-amber/25 bg-amber/10 text-amber",
  rose: "border-rose/25 bg-rose/10 text-rose",
  teal: "border-teal/25 bg-teal/10 text-teal",
};

export function Badge({
  children,
  tone = "neutral",
  className,
  dot,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium leading-4",
        badgeTones[tone],
        className,
      )}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

const healthTone: Record<Health, { tone: BadgeTone; label: string; dot: string }> = {
  "on-track": { tone: "green", label: "On track", dot: "bg-green" },
  "at-risk": { tone: "amber", label: "At risk", dot: "bg-amber" },
  "off-track": { tone: "rose", label: "Off track", dot: "bg-rose" },
  planning: { tone: "blue", label: "Planning", dot: "bg-blue" },
};

export function HealthBadge({ health, className }: { health: Health; className?: string }) {
  const meta = healthTone[health];
  return (
    <Badge tone={meta.tone} className={className}>
      <span className={cn("size-1.5 rounded-full", meta.dot)} aria-hidden />
      {meta.label}
    </Badge>
  );
}

const severityTone: Record<RiskSeverity, BadgeTone> = {
  critical: "rose",
  high: "amber",
  medium: "blue",
  low: "neutral",
};

export function SeverityBadge({ severity, score }: { severity: RiskSeverity; score?: number }) {
  return (
    <Badge tone={severityTone[severity]}>
      <span className="capitalize">{severity}</span>
      {score !== undefined && <span className="mono opacity-80">· {score}</span>}
    </Badge>
  );
}

export function StatusDot({ tone = "green", pulse }: { tone?: "green" | "amber" | "rose" | "blue"; pulse?: boolean }) {
  const colors = { green: "bg-green", amber: "bg-amber", rose: "bg-rose", blue: "bg-blue" };
  return <span className={cn("inline-block size-1.5 shrink-0 rounded-full", colors[tone], pulse && "pulse-dot")} />;
}

/* ---------------- avatars ---------------- */

export function Avatar({
  person,
  size = 24,
  className,
  ring,
}: {
  person?: Pick<Person, "name" | "initials" | "color">;
  size?: number;
  className?: string;
  ring?: boolean;
}) {
  const initials = person?.initials ?? "?";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold tracking-tight",
        ring && "ring-2 ring-surface",
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(8, size * 0.37),
        color: person?.color ?? "#aeb8cc",
        background: `${person?.color ?? "#64748b"}1f`,
        border: `1px solid ${person?.color ?? "#64748b"}45`,
      }}
      title={person?.name}
      aria-label={person?.name}
    >
      {initials}
    </span>
  );
}

export function AvatarStack({
  people,
  max = 3,
  size = 22,
}: {
  people: Pick<Person, "name" | "initials" | "color">[];
  max?: number;
  size?: number;
}) {
  const visible = people.slice(0, max);
  return (
    <span className="inline-flex items-center">
      {visible.map((p, i) => (
        <span key={p.name} className="-ml-1.5 first:ml-0" style={{ zIndex: visible.length - i }}>
          <Avatar person={p} size={size} ring />
        </span>
      ))}
      {people.length > max && (
        <span
          className="-ml-1.5 inline-flex items-center justify-center rounded-full border border-line-strong bg-surface-3 text-[9px] font-medium text-muted ring-2 ring-surface"
          style={{ width: size, height: size }}
        >
          +{people.length - max}
        </span>
      )}
    </span>
  );
}

/* ---------------- progress & charts ---------------- */

export function Progress({
  value,
  className,
  tone = "violet",
  height = 5,
}: {
  value: number;
  className?: string;
  tone?: "violet" | "green" | "amber" | "rose" | "blue";
  height?: number;
}) {
  const colors = {
    violet: "bg-gradient-to-r from-[#6f63ed] to-[#918aff]",
    green: "bg-green",
    amber: "bg-amber",
    rose: "bg-rose",
    blue: "bg-blue",
  };
  return (
    <div
      className={cn("w-full overflow-hidden rounded-full bg-[#1b263c]", className)}
      style={{ height }}
      role="progressbar"
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-500", colors[tone])}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function Sparkline({
  values,
  className,
  tone = "#918aff",
  width = 72,
  height = 24,
}: {
  values: number[];
  className?: string;
  tone?: string;
  width?: number;
  height?: number;
}) {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1 || 1)) * width},${height - ((v - min) / range) * (height - 4) - 2}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={cn("overflow-visible", className)} width={width} height={height} aria-hidden>
      <polyline points={points} fill="none" stroke={tone} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
    </svg>
  );
}

/* ---------------- inputs ---------------- */

export function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
  className,
  shortcut,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  shortcut?: string;
}) {
  return (
    <div className={cn("relative flex items-center", className)}>
      <Search className="pointer-events-none absolute left-2.5 size-3.5 text-faint" strokeWidth={1.8} />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-8 w-full rounded-lg border border-line bg-base-raised/70 pl-8 pr-8 text-[12px] text-ink placeholder:text-faint hover:border-line-strong focus:border-violet/60"
      />
      {shortcut && !value && (
        <span className="pointer-events-none absolute right-2 rounded border border-line bg-surface-2 px-1 font-mono text-[9px] text-faint">
          {shortcut}
        </span>
      )}
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute right-2 text-faint hover:text-ink"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export function TextInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-9 w-full rounded-lg border border-line bg-base-raised/60 px-3 text-[12.5px] text-ink placeholder:text-faint hover:border-line-strong focus:border-violet/60",
        className,
      )}
      {...rest}
    />
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "min-h-[80px] w-full resize-y rounded-lg border border-line bg-base-raised/60 px-3 py-2 text-[12.5px] leading-relaxed text-ink placeholder:text-faint hover:border-line-strong focus:border-violet/60",
        className,
      )}
      {...rest}
    />
  );
}

export function Select({
  value,
  onChange,
  children,
  className,
  label,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return (
    <div className={cn("relative inline-flex", className)}>
      {label && <span className="sr-only">{label}</span>}
      <select
        value={value}
        onChange={onChange}
        aria-label={label}
        className="h-8 w-full appearance-none rounded-lg border border-line bg-surface-2 py-0 pl-2.5 pr-7 text-[11.5px] font-medium text-ink-soft hover:border-line-strong focus:border-violet/60"
        {...rest}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-5 py-3">
      <div className="min-w-0">
        <p className="text-[12.5px] font-medium text-ink-soft">{label}</p>
        {description && <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-[20px] w-[34px] shrink-0 rounded-full border transition-colors",
          checked ? "border-violet/50 bg-violet/70" : "border-line-strong bg-surface-3",
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        <span
          className={cn(
            "absolute top-[2px] size-[14px] rounded-full bg-white transition-transform",
            checked ? "left-[2px] translate-x-[14px]" : "left-[2px]",
          )}
        />
      </button>
    </div>
  );
}

/* ---------------- modal ---------------- */

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.setTimeout(() => {
      ref.current?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
    }, 30);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;
  const sizes = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-[#03060d]/75 px-4 py-[8vh] backdrop-blur-[3px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : "Dialog"}
        className={cn(
          "animate-enter w-full overflow-hidden rounded-xl border border-line-strong bg-[#0d1524] shadow-[0_40px_120px_-30px_rgba(0,0,0,.9)]",
          sizes[size],
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
            {description && <p className="mt-1 max-w-prose text-[11.5px] leading-relaxed text-muted">{description}</p>}
          </div>
          <IconButton label="Close dialog" onClick={onClose} className="-mr-1 -mt-1">
            <X className="size-4" />
          </IconButton>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-base-raised/60 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ---------------- states ---------------- */

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  compact,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center", compact ? "px-4 py-8" : "px-6 py-14", className)}>
      <div className="mb-3 flex size-9 items-center justify-center rounded-xl border border-line bg-surface-2 text-muted">
        <Icon className="size-4" strokeWidth={1.7} />
      </div>
      <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-sm text-[11.5px] leading-relaxed text-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("shimmer rounded-md", className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-4 animate-spin text-violet", className)} aria-label="Loading" />;
}

export function InlineCheck({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-muted">
      <Check className="size-3 text-green" strokeWidth={2} />
      {children}
    </span>
  );
}

/* ---------------- tabs ---------------- */

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-1 overflow-x-auto", className)} role="tablist" aria-label="View tabs">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === value}
          onClick={() => onChange(tab.id)}
          className={cn(
            "relative flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-colors",
            tab.id === value ? "bg-surface-2 text-ink" : "text-muted hover:bg-surface-2/60 hover:text-ink-soft",
          )}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className={cn("rounded px-1 font-mono text-[9.5px]", tab.id === value ? "bg-surface-3 text-ink-soft" : "text-faint")}>
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/* ---------------- tooltip-ish label ---------------- */

export function Tip({ children, label }: { children: ReactNode; label: string }) {
  return (
    <span className="tip inline-flex" data-tip={label}>
      {children}
    </span>
  );
}

/* ---------------- segmented control ---------------- */

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div>
      <p className="mb-1 text-[10px] font-medium uppercase tracking-[0.08em] text-faint">{label}</p>
      <div className="flex rounded-lg border border-line bg-base-raised/60 p-0.5" role="radiogroup" aria-label={label}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(option.value)}
              className={cn(
                "flex-1 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors",
                active ? "bg-surface-3 text-ink shadow-[inset_0_1px_0_rgba(255,255,255,.04)]" : "text-faint hover:text-ink-soft",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
