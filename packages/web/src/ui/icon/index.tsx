import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, Show } from "solid-js";

import { loadIcon, type IconData } from "./loadIcon";

const scaled = (size: string, ratio: number) => (ratio === 1 ? size : `calc(${size} * ${ratio})`);

/**
 * Draws nothing until the icon is loaded, and `fallback` when it cannot be, so a button with only an icon needs a label
 * of its own.
 * 1em high by default; given only one of `width` and `height`, the other follows the icon's aspect ratio.
 * @example
 *   <button type="button" aria-label="閉じる"><Icon icon="mdi:close" /></button>
 */
export const Icon = (p: { icon: string; width?: string; height?: string; class?: string; fallback?: JSX.Element }) => {
  const [data, setData] = createSignal<IconData>();
  const [failed, setFailed] = createSignal(false);
  createEffect(() => p.icon, (name) => {
    let current = true;
    void loadIcon(name).then((loaded) => {
      if (!current) return;
      setData(loaded);
      setFailed(loaded === undefined);
    });
    return () => {
      current = false;
    };
  });
  const size = (icon: { width: number; height: number }) => {
    const ratio = icon.width / icon.height;
    if (p.width !== undefined && p.height !== undefined) return { width: p.width, height: p.height };
    if (p.width !== undefined) return { width: p.width, height: scaled(p.width, 1 / ratio) };
    const height = p.height ?? "1em";
    return { width: scaled(height, ratio), height };
  };

  return (
    <Show when={data()} fallback={failed() ? p.fallback : undefined}>
      {(icon) => (
        <svg class={p.class}
          style={{ display: "inline-block", ...size(icon()) }}
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${icon().width} ${icon().height}`}
          aria-hidden="true"
          // oxlint-disable-next-line solid/no-innerhtml -- the bodies come from the Iconify API, as SVG markup.
          innerHTML={icon().body}
        />
      )}
    </Show>
  );
};
