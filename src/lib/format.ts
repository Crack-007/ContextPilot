export function formatDate(value: string, opts: { short?: boolean } = {}): string {
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: opts.short ? "short" : "short",
    day: "numeric",
    year: opts.short ? undefined : "numeric",
  }).format(date);
}

export function formatDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

export function truncate(value: string, max = 64): string {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

export function titleCase(value: string): string {
  return value
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function daysFromNow(value: string, now = new Date("2026-07-15T09:00:00Z")): number {
  const date = new Date(`${value}T12:00:00Z`);
  return Math.round((date.getTime() - now.getTime()) / 86_400_000);
}

export function humanDue(value: string): string {
  const days = daysFromNow(value);
  if (days === 0) return "Due today";
  if (days < 0) return `${Math.abs(days)}d overdue`;
  if (days < 30) return `Due in ${days}d`;
  return `Due ${formatDate(value)}`;
}

export function greeting(now = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function downloadFile(filename: string, contents: string, mime = "application/json"): void {
  const blob = new Blob([contents], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
