import { chromium, type Browser, type CDPSession, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { preview, type PreviewServer } from "vite";
import { afterAll, beforeAll, it } from "vitest";

import type { Activity, Size } from "./page/main";
import { createReport } from "./report";

const report = createReport("page");
let browser: Browser;
let server: PreviewServer;
beforeAll(async () => {
  server = await preview({ configFile: fileURLToPath(new URL("page/vite.config.ts", import.meta.url)), preview: { port: 3392, strictPort: true } });
  browser = await chromium.launch();
});
afterAll(async () => {
  report.save();
  await browser?.close();
  await server?.close();
});

/** In milliseconds. What takes longer is told as `gaveUp`, and ends what is measured on that page. */
const patience = 30_000;

const small: Size = { referents: 30, relations: 0, sections: 0, commits: 20, length: 1000, annotations: 10, sittings: 10 };

/** What the main thread was at work, in milliseconds. */
const busyOf = async (devtools: CDPSession): Promise<number> => {
  const { metrics } = await devtools.send("Performance.getMetrics");
  return metrics.find(({ name }) => name === "TaskDuration")!.value * 1000;
};

/** With `PERF_PROFILE` set, each act leaves a CPU profile in `results/`, which the devtools of a browser open. */
const profiled = process.env.PERF_PROFILE !== undefined;

const saveProfile = async (devtools: CDPSession, name: string): Promise<void> => {
  const { profile } = await devtools.send("Profiler.stop");
  const folder = fileURLToPath(new URL("results/", import.meta.url));
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}${name.replaceAll(/[^\w=]+/g, "_")}.cpuprofile`, JSON.stringify(profile));
};

/** Opens the notebook on data of `size`, then does each of `acts` in order. */
const measure = async (size: Partial<Size>, acts: Readonly<Record<string, (page: Page) => Promise<Activity>>> = {}) => {
  const full = { ...small, ...size };
  const told = Object.entries(size).map(([key, value]) => `${key}=${value}`).join(" ") || "small";
  const page = await browser.newPage();
  try {
    await page.goto("http://127.0.0.1:3392/");
    await page.evaluate((each) => window.measured.store(each), full);
    const devtools = await page.context().newCDPSession(page);
    await devtools.send("Performance.enable");
    if (profiled) await devtools.send("Profiler.enable");
    const all = { "open the notebook": (it: Page) => it.evaluate(() => window.measured.open()), ...acts };
    for (const [name, act] of Object.entries(all)) {
      const run = async () => {
        const before = await busyOf(devtools);
        if (profiled) await devtools.send("Profiler.start");
        const activity = await act(page);
        if (profiled) await saveProfile(devtools, `${told} ${name}`);
        return { ...activity, busy: await busyOf(devtools) - before };
      };
      const activity = await Promise.race([
        run(), new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), patience)),
      ]);
      if (!activity) {
        report.add(name, told, { gaveUp: patience });
        return;
      }
      report.add(name, told, activity);
    }
    report.add("elements on the page", told, { count: await page.evaluate(() => window.measured.elements()) });
  } finally {
    // A page whose script does not end closes with its context only.
    void page.close().catch(() => {});
  }
};

const elsewhere = {
  "a commit from elsewhere": (page: Page) => page.evaluate(() => window.measured.writeElsewhere()),
  "a referent from elsewhere": (page: Page) => page.evaluate(() => window.measured.renameElsewhere()),
};

const typing = {
  "type a character and commit it": (page: Page) => page.evaluate(() => window.measured.watching(() => {
    const text = document.querySelectorAll<HTMLElement>("article [data-testid=editable-text]")[1]!;
    text.focus();
    document.execCommand("insertText", false, "あ");
    text.blur();
  })),
};

const history = {
  "open the history": (page: Page) => page.evaluate(() => window.measured.press("履歴")),
  "show a past body with its diff": (page: Page) => page.evaluate(() => window.measured.chooseEntry(1)),
};

const longHistory = {
  "open the history": history["open the history"],
  "read the whole history": (page: Page) => page.evaluate(() => window.measured.readWholeHistory()),
  "show a past body with its diff": history["show a past body with its diff"],
};

const map = { "open the relation map": (page: Page) => page.evaluate(() => window.measured.press("関係性マップ")) };

const topic = { "open a topic": (page: Page) => page.evaluate(() => window.measured.openTopic()) };

const agent = {
  "an agent, 50 commands a second": (page: Page) => page.evaluate(() => window.measured.agent(20, 50)),
  "an agent, all at once": (page: Page) => page.evaluate(() => window.measured.agent(20)),
};

const cases: readonly (readonly [Partial<Size>, Parameters<typeof measure>[1]])[] = [
  [{}, { ...elsewhere, ...typing, ...history }],
  [{}, agent],
  [{ referents: 300 }, elsewhere],
  [{ referents: 1000 }, elsewhere],
  [{ referents: 3000 }, elsewhere],
  [{ commits: 1000, length: 10_000 }, { ...elsewhere, ...typing, ...history }],
  [{ commits: 1000, length: 50_000 }, { ...elsewhere, ...typing, ...history }],
  [{ commits: 200, length: 10_000, annotations: 300 }, { ...elsewhere, ...typing, ...history }],
  [{ commits: 200, length: 10_000, annotations: 1000 }, { ...elsewhere, ...typing }],
  [{ sections: 30 }, { ...elsewhere, ...typing, ...history }],
  [{ sections: 100 }, { ...elsewhere, ...typing, ...history }],
  [{ sections: 300 }, { ...elsewhere, ...typing, ...history }],
  [{ commits: 300, sittings: 300 }, longHistory],
  [{ commits: 1000, sittings: 1000 }, longHistory],
  [{ referents: 50, relations: 100 }, { ...topic, ...map }],
  [{ referents: 200, relations: 400 }, { ...topic, ...map }],
  [{ referents: 1000, relations: 2000 }, map],
  [{ referents: 1000, commits: 500, length: 20_000, annotations: 200 }, agent],
];

for (const [size, acts] of cases) it.concurrent(`shows ${JSON.stringify(size)}`, () => measure(size, acts));
