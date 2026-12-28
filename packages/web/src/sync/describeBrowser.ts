// In this order, as the agent of a later one also names the earlier: Edge and Opera name Chrome, and Chrome Safari.
const browsers = [[/Edg/, "Edge"], [/OPR\//, "Opera"], [/Firefox\/|FxiOS/, "Firefox"], [/Chrome\/|CriOS/, "Chrome"], [/Safari\//, "Safari"]] as const;

// iPhone and Android agents name Mac OS X and Linux too.
const systems = [[/iPhone|iPad/, "iOS"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X/, "macOS"], [/CrOS/, "ChromeOS"], [/Linux/, "Linux"]] as const;

const firstOf = (names: readonly (readonly [RegExp, string])[], agent: string): string | undefined =>
  names.find(([pattern]) => pattern.test(agent))?.[1];

/**
 * A short name of the browser with the `User-Agent` `agent`, for the user to tell their devices apart.
 * @example
 *   describeBrowser("Mozilla/5.0 (Windows NT 10.0; Win64; x64) … Chrome/140.0.0.0 Safari/537.36"); // "Chrome (Windows)"
 */
export const describeBrowser = (agent: string): string => {
  const system = firstOf(systems, agent);
  return `${firstOf(browsers, agent) ?? "不明なブラウザ"}${system === undefined ? "" : ` (${system})`}`;
};
