import { describe, expect, it } from "vitest";

import { PieceId } from "@/core/domain/id";
import { Piece } from "@/core/domain/model/Piece";
import { Placement } from "@/core/domain/editing/Placement";

import { VisibleText, type EditCommand, type VisibleChar } from "./VisibleText";

const applied = (placement: Placement, pieces: Map<PieceId, string>, commands: readonly EditCommand[]): string => {
  let next = placement;
  for (const command of commands) {
    if (command.kind === "removeRange") {
      next = Placement.remove(next, command.payload.spans);
      continue;
    }
    const result = Placement.insertAfter(next, command.payload.after, [Piece.span(command.payload.piece)]);
    if (!result.ok) throw new Error(result.error.kind);
    next = result.placement;
    pieces.set(command.payload.piece.id, command.payload.piece.text);
  }
  return VisibleText.of(next, (id) => pieces.get(id)).map((char) => char.text).join("");
};

const setup = (text: string) => {
  const piece = { id: PieceId.generate(), text };
  const pieces = new Map([[piece.id, piece.text]]);
  const inserted = Placement.insertAfter(Placement.empty, null, [Piece.span(piece)]);
  if (!inserted.ok) throw new Error(inserted.error.kind);
  const chars: VisibleChar[] = VisibleText.of(inserted.placement, (id) => pieces.get(id));
  const edit = (next: string) => {
    const commands = VisibleText.diff(chars, next, PieceId.generate);
    return { commands, text: applied(inserted.placement, pieces, commands), edited: VisibleText.edited(chars, next, commands) };
  };
  return { chars, edit };
};

describe("VisibleText.diff", () => {
  it("writes inserted text after the last unchanged character", () => {
    const { commands, text } = setup("Hello world").edit("Hello, world");
    expect(commands.map((command) => command.kind)).toEqual(["writeText"]);
    expect(text).toBe("Hello, world");
  });

  it("removes deleted text", () => {
    const { commands, text } = setup("Hello world").edit("Hello");
    expect(commands.map((command) => command.kind)).toEqual(["removeRange"]);
    expect(text).toBe("Hello");
  });

  it("replaces the changed middle", () => {
    expect(setup("Hello world").edit("Help world").text).toBe("Help world");
  });

  it("writes at the start and replaces everything", () => {
    expect(setup("world").edit("Hello world").text).toBe("Hello world");
    expect(setup("abc").edit("xyz").text).toBe("xyz");
  });

  it("counts code points, so a surrogate pair is never split", () => {
    expect(setup("a😀b").edit("a😀😀b").text).toBe("a😀😀b");
  });

  it("returns no commands when nothing changed", () => {
    expect(setup("same").edit("same").commands).toEqual([]);
  });

  it("tells the characters after its commands, those kept by the references they had", () => {
    const { chars, edit } = setup("Hello world");
    for (const next of ["Help! world", "Hello", "", "Oh, Hello world", "a😀b", "Hello world"]) {
      expect(edit(next).edited.map((char) => char.text).join("")).toBe(next);
    }
    const after = edit("Help! world").edited;
    expect([after[0], after.at(-1)]).toEqual([chars[0], chars.at(-1)]);
  });

  describe("at the edges of spans, of which characters are removed", () => {
    /** Brackets in `text` are the ends of spans. Each of `edits` is the next text shown, and then each span is read. */
    const spansAfter = (text: string, ...edits: string[]) => {
      const piece = { id: PieceId.generate(), text: text.replace(/[[\]]/g, "") };
      const pieces = new Map<PieceId, string>([[piece.id, piece.text]]);
      const [starts, ends]: [number[], number[]] = [[], []];
      let offset = 0;
      for (const char of text) {
        if (char === "[") starts.push(offset);
        else if (char === "]") ends.push(offset - 1);
        else offset += 1;
      }
      const at = (index: number) => ({ piece: piece.id, offset: index });
      let placement: Placement = [{ span: Piece.span(piece), state: { kind: "visible" } }];
      const charsNow = () => VisibleText.of(placement, (id) => pieces.get(id));
      for (const next of edits) {
        const base = charsNow();
        const commands = VisibleText.diff(base, next, PieceId.generate, { spans: { placement, ends: ends.map(at) } });
        for (const command of commands) {
          if (command.kind === "removeRange") {
            placement = Placement.remove(placement, command.payload.spans);
            continue;
          }
          const inserted = Placement.insertAfter(placement, command.payload.after, [Piece.span(command.payload.piece)]);
          if (!inserted.ok) throw new Error(inserted.error.kind);
          placement = inserted.placement;
          pieces.set(command.payload.piece.id, command.payload.piece.text);
        }
        expect(charsNow()).toEqual(VisibleText.edited(base, next, commands));
        expect(charsNow().map((char) => char.text).join("")).toBe(next);
      }
      const shown = charsNow();
      const rangeOf = VisibleText.rangeIn(placement, shown);
      return starts.map((start, index) => {
        const range = rangeOf({ start: at(start), end: at(ends[index]!) });
        return range && shown.slice(range.start, range.end + 1).map((char) => char.text).join("");
      });
    };

    it("leaves what is typed there out, in one edit or in several", () => {
      expect(spansAfter("p [Kyoto] q", "p KyotO q")).toEqual(["Kyot"]);
      expect(spansAfter("p [Kyoto] q", "p Kyot q", "p KyotX q", "p KyotXY q")).toEqual(["Kyot"]);
      expect(spansAfter("p [Kyoto] q", "p kyoto q")).toEqual(["yoto"]);
      expect(spansAfter("p [Kyoto] q", "p yoto q", "p Xyoto q", "p XYyoto q")).toEqual(["yoto"]);
      expect(spansAfter("[Kyoto]", "yoto", "yot", "Xyot", "XyotY")).toEqual(["yot"]);
    });

    it("keeps what is typed in the middle in", () => {
      expect(spansAfter("p [Kyoto] q", "p KyXto q", "p KyXYto q")).toEqual(["KyXYto"]);
      expect(spansAfter("p [Kyoto] q", "p KyXto q", "p KyYto q")).toEqual(["KyYto"]);
    });

    it("leaves it out of both of two that meet", () => {
      expect(spansAfter("[ab][cd]", "ad", "aXd")).toEqual(["a", "d"]);
      expect(spansAfter("[ab][cd]", "aXd")).toEqual(["a", "d"]);
    });

    it("shows none of what replaces all of one", () => {
      expect(spansAfter("p [Kyoto] q", "p Osaka q")).toEqual([undefined]);
      expect(spansAfter("[Kyoto]", "", "Osaka")).toEqual([undefined]);
    });
  });

  it("takes a character typed beside one like it to be where the caret is, as far as the text allows", () => {
    const { chars } = setup("go Kyoto");
    const typed = (next: string, caret: number) => {
      const commands = VisibleText.diff(chars, next, PieceId.generate, { caret });
      const edited = VisibleText.edited(chars, next, commands, { caret });
      expect(edited.map((char) => char.text).join("")).toBe(next);
      return edited.findIndex(({ ref }) => ref.piece !== chars[0]!.ref.piece);
    };
    expect(typed("go KKyoto", 4)).toBe(3);
    expect(typed("go KKyoto", 5)).toBe(4);
    expect(typed("go Kyotoo", 9)).toBe(8);
    expect(typed("Xgo Kyoto", 9)).toBe(0);
    expect(typed("go KyXoto", 0)).toBe(5);
  });

  it("finds a character by its reference", () => {
    const { chars } = setup("abc");
    expect(VisibleText.indexOf(chars, chars[2]!.ref)).toBe(2);
  });

  it("finds the same through an index, also in a piece that another splits and parts of which are removed", () => {
    const { chars } = setup("abcdef");
    const other = setup("XY").chars;
    const shown = [...chars.slice(0, 2), ...other, ...chars.slice(3)];
    const indexOf = VisibleText.indexIn(shown);
    const all = [...chars, ...other].map(({ ref }) => ref);
    expect(all.map(indexOf)).toEqual([0, 1, -1, 4, 5, 6, 2, 3]);
    expect(all.map(indexOf)).toEqual(all.map((ref) => VisibleText.indexOf(shown, ref)));
  });
});
