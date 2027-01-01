import { Details, type DocumentId } from "@/core/domain/id";
import type { Block } from "@/core/domain/model/Document";
import { StyleRef } from "@/core/domain/model/Vocabulary";

import { Annotate, type Step } from "./Annotate";
import { Nesting, type BlockAt, type Body, type Place } from "./Nesting";
import { Prediction } from "./Prediction";
import { Referents, type Views } from "./Referents";

const blockAt = (views: Views, { document, block }: BlockAt): Block | undefined =>
  Nesting.blocksOf(views, document).find(({ id }) => id === block);

const isHeading = (block: Block | undefined): boolean => block?.kind === "text" && StyleRef.is(block.style, "heading");

const isWithin = (at: BlockAt, section: BlockAt | undefined): boolean =>
  section !== undefined && ((section.document === at.document && section.block === at.block) || isWithin(at, section.section));

/** Right before or after where it is. */
const isOwnPlace = (views: Views, at: BlockAt, to: Place): boolean => {
  if (to.document !== at.document) return false;
  const blocks = Nesting.blocksOf(views, at.document);
  return to.after === at.block || to.after === (blocks[blocks.findIndex(({ id }) => id === at.block) - 1]?.id ?? null);
};

/** A heading names its body, so that it stays, and nothing goes before one that starts a body. */
const moves = (views: Views, at: BlockAt): boolean => {
  const block = blockAt(views, at);
  return block !== undefined && !isHeading(block);
};

/** Whether the block may go to `to`, which is another place than its own. */
const allows = (views: Views, at: BlockAt, to: Place): boolean => {
  if (!moves(views, at) || isOwnPlace(views, at, to) || isWithin(at, to.section)) return false;
  if (to.after !== null) return true;
  // A section does not start with a section, so that no level is skipped.
  if (to.section && blockAt(views, at)?.kind === "embed") return false;
  return !isHeading(Nesting.blocksOf(views, to.document)[0]);
};

/** With `alone`, into a new section there. A section that is left without a block goes. None when there is no block at `at`. */
const steps = (views: Views, at: BlockAt, to: Place, alone = false): readonly Step[] => {
  const block = blockAt(views, at);
  if (!block) return [];
  const across = (document: DocumentId, previous: readonly Block[]) =>
    Annotate.moveBlockAcross(block, at.document, document, previous.map(({ id }) => id));
  const moving = (): readonly Step[] => {
    if (alone) {
      const section = Annotate.newEmptySection(to.document, to.after);
      return [...section.steps, ...across(section.body, [])];
    }
    if (to.document === at.document) return [Annotate.moveBlock(at.document, at.block, to.after)];
    const blocks = Nesting.blocksOf(views, to.document);
    return across(to.document, blocks.slice(0, blocks.findIndex(({ id }) => id === to.after) + 1));
  };
  const moved = moving();
  const { views: after } = Prediction.of(views, moved);
  return at.section && Nesting.blocksOf(after, at.document).length === 0 ? [...moved, ...Nesting.remove(after, at.section)] : moved;
};

const outermostOf = ({ document, section }: Body): Body => (section ? outermostOf(section) : { document, section });

/** In the order of the page, those in `moving` left out. `around` are the documents that show this one. */
const placesIn = (views: Views, body: Body, moving: BlockAt, around: readonly DocumentId[] = []): Place[] => {
  const shown = [...around, body.document];
  const inside = (block: Block): Place[] => {
    if (block.kind !== "embed" || block.id === moving.block) return [];
    const document = Details.of(block.referent);
    const known = views.view({ kind: "document", id: document }) !== undefined;
    return known && !shown.includes(document) ? placesIn(views, { document, section: { ...body, block: block.id } }, moving, shown) : [];
  };
  return [
    { ...body, after: null },
    ...Nesting.blocksOf(views, body.document).flatMap((block) => [...inside(block), { ...body, after: block.id }]),
  ];
};

/** The next place up or down the outermost body, in and out of the sections in it. `undefined` from the last one. */
const next = (views: Views, at: BlockAt, by: "up" | "down"): Place | undefined => {
  const places = placesIn(views, outermostOf(at), at);
  const own = places.findIndex((place) => isOwnPlace(views, at, place));
  // The places right before and after it are both its own.
  const ahead = by === "up" ? places.slice(0, Math.max(0, own)).reverse() : places.slice(own + 2);
  return ahead.find((place) => allows(views, at, place));
};

/** Of all in the block, line by line. */
const textOf = (views: Views, at: BlockAt, around: readonly DocumentId[] = []): string => {
  const block = blockAt(views, at);
  if (!block) return "";
  if (block.kind === "text") return Referents.textOfChunks(views, [block.chunk]);
  const document = Details.of(block.referent);
  if (around.includes(document)) return "";
  return Nesting.blocksOf(views, document)
    .map(({ id }) => textOf(views, { document, block: id, section: at }, [...around, document])).join("\n");
};

/** How a block goes to another place of the outermost body that shows it, along with what it holds. */
export const Moving = { moves, allows, steps, next, textOf };
