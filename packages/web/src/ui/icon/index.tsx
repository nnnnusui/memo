import { createEffect, createSignal, Show } from "solid-js";

import { loadIcon, type IconData } from "./loadIcon";

/** `size` times `ratio`, kept as is when the ratio is 1. */
const scaled = (size: string, ratio: number) => (ratio === 1 ? size : `calc(${size} * ${ratio})`);

/**
 * An icon by its Iconify name (`mdi:close`), drawn inline once `loadIcon` has fetched it; nothing is drawn until then,
 * or when it cannot be loaded, so a button with only an icon needs its own label. Sized 1em high by default; given
 * only one of `width` and `height`, the other follows the icon's aspect ratio.
 *
 * Taken from legacity_util `shared-web` (`components/ui/Icon`), with the icons fetched from the Iconify API instead of
 * bundled at build time.
 * @example
 * ```tsx
 * <button type="button" aria-label="閉じる"><Icon icon="mdi:close" /></button>
 * ```
 */
export const Icon = (p: { icon: string; width?: string; height?: string; class?: string }) => {
  const [data, setData] = createSignal<IconData>();
  createEffect(() => p.icon, (name) => {
    let current = true;
    void loadIcon(name).then((loaded) => {
      if (current) setData(loaded);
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
    <Show when={data()}>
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
