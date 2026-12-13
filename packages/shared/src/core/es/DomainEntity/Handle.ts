import type { DomainCommand } from "../DomainCommand";
import { Arg0, Call1, TypeLambda1 } from "hkt-core";

export type AnyHandleParams = {
  state: any;
  commandKind: any;
  commandPayload: any;
  resultEvents: any;
  resultError: any;
};
export type HandleParams<T extends AnyHandleParams> = T;
export type AnyHandleParamsByKind = Record<PropertyKey, AnyHandleParams>;

export type Handle<Params extends AnyHandleParams>
  = (
    state: Params["state"],
    command: DomainCommand<Params["commandKind"], Params["commandPayload"]>,
  ) => HandleResult<Params["resultEvents"], Params["resultError"]>;
export interface HandleHkt extends TypeLambda1 {
  return: Handle<Arg0<this>>;
}

export type HandleResult<Events, Error>
  = { ok: true; events: Events }
  | { ok: false; error: Error };
type AnyHandleResult = HandleResult<unknown, unknown>;
type EventsFromHandleResult<T extends AnyHandleResult> = Extract<T, { ok: true }> extends { events: infer Events } ? Events : never;
type ErrorFromHandleResult<T extends AnyHandleResult> = Extract<T, { ok: false }> extends { error: infer Error } ? Error : never;

export type AnyHandleByKind = Record<PropertyKey, (state: any, command: DomainCommand<any, any>) => HandleResult<any, any>>;

export type HandleParamsByKindFromHandle<HandleByKind extends AnyHandleByKind> = {
  [Kind in keyof HandleByKind]: {
    state: Parameters<HandleByKind[Kind]>[0];
    commandKind: Kind;
    commandPayload: Parameters<HandleByKind[Kind]>[1] extends DomainCommand<string, infer Payload> ? Payload : never;
    resultEvents: EventsFromHandleResult<ReturnType<HandleByKind[Kind]>>;
    resultError: ErrorFromHandleResult<ReturnType<HandleByKind[Kind]>>;
  };
};

export type HandleParamsWrapped<
  Wrapper extends TypeLambda1,
  Base extends AnyHandleParams,
> = {
  state: Call1<Wrapper, Base["state"]>;
  commandKind: Base["commandKind"];
  commandPayload: Base["commandPayload"];
  resultEvents: Base["resultEvents"];
  resultError: Base["resultError"];
};
export type HandleParamsByKindWrapped<
  Wrapper extends TypeLambda1,
  Base extends AnyHandleParamsByKind,
> = {
  [Kind in keyof Base]: HandleParamsWrapped<Wrapper, Base[Kind]>;
};
