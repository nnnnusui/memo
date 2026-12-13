import { DomainCommand } from "../DomainCommand";
import { DomainEvent } from "../DomainEvent";
import { AnyApplyByKind, ApplyHkt, ApplyParamsByKindFromApply, EventInputsFromApplyByKind } from "./Apply";
import { DomainEntityAtom } from "./DomainEntity";
import { AnyHandleByKind, HandleHkt, HandleParamsByKindFromHandle, HandleResult } from "./Handle";
import { FnFromParamsByKind } from "./type";

export const on = <State>() => <
  ApplyByKind extends AnyApplyByKind,
>(
  getApplyByKind: (p: {
    apply: DefineApply<State>;
  }) => ApplyByKind,
) => <
  HandleByKind extends AnyHandleByKind,
>(
  getHandleByKind: (p: {
    handle: DefineHandle<State, ApplyByKind>;
  }) => HandleByKind,
): DomainEntityAtom<
  ApplyParamsByKindFromApply<ApplyByKind>,
  HandleParamsByKindFromHandle<HandleByKind>
> => {
  const applyByKind = getApplyByKind({
    apply: (handler) => (state: State, event: DomainEvent<string, any>) => handler({ state, event }),
  });
  const handleByKind = getHandleByKind({
    handle: () => (handler) => (state: State, command: DomainCommand<string, any>) => handler({ state, command }),
  });

  const apply = ((state: State, event: DomainEvent<string, any>) => {
    const handler = applyByKind[String(event.kind)];
    if (!handler) throw new Error(`No handler defined for event kind: ${event.kind}`);
    return handler(state, event);
  }) as FnFromParamsByKind<ApplyHkt, ApplyParamsByKindFromApply<ApplyByKind>>;

  const handle = ((state: State, command: DomainCommand<string, any>) => {
    const handler = handleByKind[String(command.kind)];
    if (!handler) throw new Error(`No handler defined for command kind: ${command.kind}`);
    return handler(state, command);
  }) as FnFromParamsByKind<HandleHkt, HandleParamsByKindFromHandle<HandleByKind>>;

  return {
    apply,
    handle,
  };
};

type DefineApply<State> = <Payload, Result = State>(
  handler: (p: {
    state: State;
    event: Omit<DomainEvent<string, Payload>, "kind">;
  }) => Result,
) => ((state: State, event: DomainEvent<string, Payload>) => Result);

type DefineHandle<
  State,
  ApplyByKind extends AnyApplyByKind,
> = <
  Payload,
  ApplyKinds extends PropertyKey[],
>() => <
  Error = unknown,
>(
  handler: (p: {
    state: State;
    command: Omit<DomainCommand<string, Payload>, "kind">;
  }) => HandleResult<EventInputsFromApplyByKind<ApplyByKind, ApplyKinds>, Error>,
) => ((
  state: State,
  command: DomainCommand<string, Payload>,
) => HandleResult<EventInputsFromApplyByKind<ApplyByKind, ApplyKinds>, Error>);
