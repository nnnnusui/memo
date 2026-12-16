import { HydrationScript } from "@solidjs/web";
import type { ParentProps } from "solid-js";

/** The document shell around the app, prerendered into the static `index.html`. */
export default function Document(props: ParentProps) {
  return (
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>memo</title>
        <HydrationScript />
      </head>
      <body class="bg-base font-sans text-main">{props.children}</body>
    </html>
  );
}
