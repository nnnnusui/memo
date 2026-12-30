import type { HistoryEntry } from "@/core/domain/readModel/History";
import { Actor } from "@/shared/core/es/Actor";
import { targetOf } from "@/shared/core/es/runtime/Command";

const who = (actor: Actor | undefined, me: Actor): string => {
  if (Actor.is(actor, me)) return "自分";
  if (actor?.kind === "user") return actor.id;
  return actor?.kind === "anonymous" ? `ゲスト ${actor.id}` : "システム";
};

const dateOf = (time: Date): string => time.toLocaleDateString("ja-JP");
const minuteOf = (time: Date): string => time.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });
/** To the minute. */
export const momentOf = (time: Date): string => `${dateOf(time)} ${minuteOf(time)}`;

const when = (began: Date, ended: Date): string => {
  if (momentOf(began) === momentOf(ended)) return momentOf(began);
  return `${momentOf(began)}–${dateOf(began) === dateOf(ended) ? minuteOf(ended) : momentOf(ended)}`;
};

const what = (changes: HistoryEntry["changes"]): string => {
  const count = (kind: string) => changes.filter(({ stream }) => targetOf(stream).kind === kind).length;
  const [texts, links, documents] = [count("textChunk"), count("link"), count("document")];
  return [
    ...(texts > 0 ? [`テキスト ${texts} か所`] : []),
    ...(links > 0 ? [`注釈 ${links} か所`] : []),
    ...(documents > 0 ? ["ブロックの構成"] : []),
  ].join("、");
};

/**
 * @example
 *   describeEntry(entry, session.actor); // { who: "自分", when: "2026/12/28 14:02–14:10", what: "テキスト 2 か所" }
 */
export const describeEntry = (entry: HistoryEntry, me: Actor) => ({
  who: who(entry.actor, me),
  when: when(new Date(entry.began), new Date(entry.ended)),
  what: what(entry.changes),
});
