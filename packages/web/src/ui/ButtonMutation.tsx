import { ComponentProps, omit } from "solid-js";

import { useReadOnly } from "@/web/fn/context/ReadOnly";

import { Button } from "./Button";
import { PolymorphicAs } from "./render/Polymorphic";

/**
 * For what changes state: disabled while `useReadOnly()` is true.
 * @example
 *   <ButtonMutation aria-label="再送" onApply={() => session.resend(id)}><Icon icon={resendIcon} /></ButtonMutation>
 */
export const ButtonMutation = <As extends PolymorphicAs>(p: ComponentProps<typeof Button<As>> & { disabled?: boolean }) => {
  const readOnly = useReadOnly();
  const wrappedProps = omit(p, "onApply", "disabled");

  return (
    <Button
      {...wrappedProps as ComponentProps<typeof Button<As>>}
      disabled={readOnly() || p.disabled}
      aria-readonly={readOnly() ? "true" : undefined}
      onApply={() => {
        if (!readOnly()) p.onApply();
      }}
    />
  );
};
