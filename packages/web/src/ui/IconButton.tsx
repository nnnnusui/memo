import { omit } from "solid-js";

import { Button } from "./Button";
import { Icon } from "./icon";
import { Polymorphic, type PolymorphicAs, type PolymorphicProps } from "./render/Polymorphic";

/**
 * `label` names the button, and shows in place of an icon that cannot be loaded. The tooltip is `title`, or `label`
 * without it.
 * @example
 *   <IconButton icon="mdi:close" label="閉じる" onApply={close} />
 *   <IconButton as={ButtonMutation} icon="mdi:plus" label="追加" onApply={add} />
 *   <IconButton as="button" type="submit" icon="mdi:plus" label="作成" />
 */
export const IconButton = <const As extends PolymorphicAs = typeof Button>(p: PolymorphicProps<As, {
  icon: string;
  label: string;
  title?: string;
}>) => {
  const wrappedProps = omit(p, "as", "icon", "label", "title");
  return (
    <Polymorphic {...wrappedProps}
      as={(p.as ?? Button) as As}
      aria-label={p.label}
      title={p.title ?? p.label}
    >
      <span class="min-w-[1em] min-h-[1em] inline-flex justify-center items-center">
        <Icon icon={p.icon} fallback={<span class="whitespace-nowrap text-xs">{p.label}</span>} />
      </span>
    </Polymorphic>
  );
};
