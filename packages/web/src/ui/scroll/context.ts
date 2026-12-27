import { Context, createContext, useContext } from "solid-js";

import { CreateApiResult } from "./createApi";

/** */
export const ScrollContext = createContext<CreateApiResult>();

export type FactoryArgs = {
  api: CreateApiResult;
  Context: Context<CreateApiResult>;
};

/** Throws outside a `<Scroll>`. */
export const useScrollContext = () => {
  const context = useContext(ScrollContext as unknown as Context<CreateApiResult | undefined>);
  if (!context) {
    throw new Error("<Scroll.Context /> is not available");
  }
  return context;
};
