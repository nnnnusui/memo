import { Context, createContext, useContext } from "solid-js";

import { CreateApiResult } from "./createApi";

/** The context a scroll's root gives its parts. */
export const ScrollContext = createContext<CreateApiResult>();

export type FactoryArgs = {
  api: CreateApiResult;
  Context: Context<CreateApiResult>;
};

/**
 * Hook to access the Scroll context.
 * Throws an error if used outside of a Scroll provider.
 */
export const useScrollContext = () => {
  const context = useContext(ScrollContext as unknown as Context<CreateApiResult | undefined>);
  if (!context) {
    throw new Error("<Scroll.Context /> is not available");
  }
  return context;
};
