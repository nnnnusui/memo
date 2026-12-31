import { createSignal, Match, onSettled, Switch } from "solid-js";

import { Notebook } from "@/web/page/Notebook";
import { initLogging } from "@/web/logger";
import { Prototype } from "@/web/page/Prototype";
import { FocusProvider } from "@/web/ui/focus";
import { KeyGuideProvider } from "@/web/ui/keyGuide";
import { ReturnKeyHint } from "@/web/ui/ReturnKeyHint";
import "./App.css";

/** `#/prototype` works on a development build of the server only. */
type Page = "notebook" | "prototype";

const pageOf = (hash: string): Page => (import.meta.env.DEV && hash === "#/prototype" ? "prototype" : "notebook");

/**
 * The build is a static shell with no routing on a server, so the page is chosen by the hash of the URL, once the app
 * runs in the browser. Prerendering the shell shows no page and starts nothing.
 */
export default function App() {
  // The app is the entry the Vite plugin renders, so it configures the loggers first, before any part logs.
  initLogging();
  const [page, setPage] = createSignal<Page>();
  onSettled(() => {
    const update = () => setPage(pageOf(window.location.hash));
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  });
  return (
    <FocusProvider>
      <KeyGuideProvider>
        <Switch>
          <Match when={page() === "notebook"}><Notebook /></Match>
          <Match when={page() === "prototype"}><Prototype /></Match>
        </Switch>
        <ReturnKeyHint />
      </KeyGuideProvider>
    </FocusProvider>
  );
}
