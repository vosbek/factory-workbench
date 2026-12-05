export interface ReadableOptions {
  files?: ReadonlySet<string>;
}
export function escapeText(value: unknown): string;
export function humanLabel(key: string): string;
export function artifactHref(path: string): string;
export function renderReadable(
  value: unknown,
  options?: ReadableOptions,
  depth?: number,
): string;
export function rawDisclosure(value: unknown, label?: string): string;
