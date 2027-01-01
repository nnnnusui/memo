import { createMemo } from "solid-js";

import type { ReferentId } from "@/core/domain/id";
import { Referents } from "@/web/notes/Referents";
import type { ClientSession } from "@/web/sync/ClientSession";

import { StyleBodyBar } from "../style/StyleBodyBar";
import { StyleDimButton } from "../style/StyleDimButton";
import { momentOf } from "./describeEntry";
import { useHistoryScope, type ChosenEntry } from "./HistoryScope";

/** Tells of what time the body is, or which sections of it are. */
export const PastBar = (props: { session: ClientSession; referent: ReferentId; entry: ChosenEntry }) => {
  const history = useHistoryScope();
  const sections = createMemo(() => (history.has(props.referent)
    ? ""
    : history.bodies().map((id) => `「${Referents.nameOfId(props.session, id) ?? "セクション"}」の`).join("")));
  return (
    <StyleBodyBar role="status">
      {sections()}{momentOf(new Date(props.entry.ended))} 時点の本文
      <StyleDimButton class="aria-pressed:border-link/60 text-xs aria-pressed:text-link"
        type="button"
        aria-pressed={history.marked() ? "true" : "false"}
        onClick={() => history.setMarked(!history.marked())}
      >
        差分を表示
      </StyleDimButton>
      <StyleDimButton class="text-xs"
        type="button"
        onClick={() => history.choose(undefined)}
      >
        最新に戻る
      </StyleDimButton>
    </StyleBodyBar>
  );
};
