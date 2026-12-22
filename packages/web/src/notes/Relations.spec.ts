import { describe, expect, it } from "vitest";

import { LinkId, MoveId, PieceId, ReferentId, WorkspaceId } from "@/core/domain/id";
import { RelationGraph, type RelationEdge } from "@/core/domain/readModel/RelationGraph";
import type { LinkState } from "@/core/domain/model/Link";
import type { ReferentState } from "@/core/domain/model/Referent";
import type { LinkKind } from "@/core/domain/model/Vocabulary";
import { Actor } from "@/shared/core/es/Actor";
import { Command, streamOf, type Target } from "@/shared/core/es/runtime/Command";
import { connectClient } from "@/web/sync/ClientSession";
import { startLocalServer } from "@/web/sync/LocalServer";

import { Annotate, type SelectedSpan, type Step } from "./Annotate";
import { Referents } from "./Referents";
import { Relations } from "./Relations";

const settle = (ms = 20) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const referentOf = (label: string, relation = false): ReferentState => ({
  id: ReferentId.generate(),
  kind: "topic",
  label,
  aliases: {},
  parent: { kind: "workspace", id: WorkspaceId.generate() },
  ...(relation ? { asRelation: true } : {}),
  deleted: false,
});

describe("Relations.candidates", () => {
  it("finds the topics marked as relations only, by label, or all of them by label for blank text", () => {
    const father = referentOf("父親", true);
    const mother = referentOf("母親", true);
    const topic = referentOf("父親");
    expect(Relations.candidates([topic, mother, father], "父").map((it) => it.id)).toEqual([father.id]);
    const byLabel = [mother, father].sort((x, y) => x.label!.localeCompare(y.label!)).map((it) => it.id);
    expect(Relations.candidates([topic, mother, father], "").map((it) => it.id)).toEqual(byLabel);
  });
});

describe("Relations.withoutKinds", () => {
  it("leaves out the edges that touch a referent of the kinds given, either end", () => {
    const memo = { ...referentOf("メモ"), kind: "memo" } as ReferentState;
    const [a, b] = [referentOf("A"), referentOf("B")];
    const mention = (subject: ReferentState, object: ReferentState): RelationEdge =>
      ({ kind: "mention", subject: subject.id, object: object.id, link: LinkId.generate() });
    const edges = [mention(memo, a), mention(a, b), mention(b, memo)];
    expect(Relations.withoutKinds(edges, [memo, a, b], ["memo"])).toEqual([edges[1]]);
    expect(Relations.withoutKinds(edges, [memo, a, b], [])).toEqual(edges);
  });
});

describe("Relations.layersOf", () => {
  it("puts the object of an upward relation above its subject, the subject of its inverse above, and symmetric ends on one layer", () => {
    const [a, b, c, s] = ["a", "b", "c", "s"].map(ReferentId.from) as [ReferentId, ReferentId, ReferentId, ReferentId];
    const [father, parent, child, sibling] = ["father", "parent", "child", "sibling"].map(ReferentId.from) as ReferentId[];
    const end = (id: ReferentId) => ({ kind: "referent", id }) as const;
    const property = (kind: LinkKind, from: ReferentId, to: ReferentId): LinkState =>
      ({ id: LinkId.generate(), kind, source: end(from), target: end(to), deleted: false });
    const words = RelationGraph.vocabulary([
      property("subRelationOf", father!, parent!), property("inverseOf", parent!, child!), property("inverseOf", sibling!, sibling!),
    ]);
    const edge = (subject: ReferentId, relation: ReferentId | undefined, object: ReferentId): RelationEdge =>
      ({ kind: "derived", subject, relation, object, stated: relation ?? father!, link: LinkId.generate() });
    expect(Relations.layersOf([
      edge(a, father, b), edge(b, child, c), edge(a, sibling, s), edge(c, undefined, a),
      { kind: "mention", subject: a, object: c, link: LinkId.generate() },
    ], parent!, words)).toEqual([
      { kind: "above", upper: b, lower: a },
      { kind: "above", upper: b, lower: c },
      { kind: "same", from: a, to: s },
    ]);
  });
});

describe("Relations over a client session", () => {
  it("builds the graph from an annotation in a referent's details, with the inverse it derives", async () => {
    const server = startLocalServer();
    const session = connectClient(server, "A", { latency: 0, grace: 0 });
    const run = async (steps: readonly Step[]) => {
      for (const step of steps) {
        const result = await server.dispatch(step.target, Command.create(step.kind, step.payload), Actor.user("A"));
        if (!result.ok) throw new Error(`${streamOf(step.target)} ${step.kind}: ${JSON.stringify(result.error)}`);
      }
      await settle();
    };
    const retain = async (targets: readonly Target[]) => {
      for (const target of targets) session.retain(target);
      await settle();
    };
    const workspace = WorkspaceId.generate();
    await run([
      { target: { kind: "workspace", id: workspace }, kind: "create", payload: { id: workspace, name: "W" } },
      { target: { kind: "access", id: workspace }, kind: "open", payload: { scope: workspace, owner: "A" } },
    ]);
    const a = Annotate.referentWithDetails("topic", "Aさん", { kind: "workspace", id: workspace });
    const b = Annotate.referentWithDetails("topic", "Bさん", { kind: "workspace", id: workspace });
    const c = Annotate.referentWithDetails("topic", "Cさん", { kind: "workspace", id: workspace });
    const father = Annotate.newRelation("父親", workspace);
    const parent = Annotate.newRelation("親", workspace);
    const child = Annotate.newRelation("子", workspace);
    const piece = { id: PieceId.generate(), text: "父はB、友はC" };
    const at = (offset: number, text: string): SelectedSpan =>
      ({ chunk: a.chunk, start: { piece: piece.id, offset }, end: { piece: piece.id, offset }, text });
    await run([
      ...a.steps, ...b.steps, ...c.steps, ...father.steps, ...parent.steps, ...child.steps,
      Annotate.defineBroader(father.relation, parent.relation),
      Annotate.defineInverse(parent.relation, child.relation),
      { target: { kind: "textChunk", id: a.chunk }, kind: "writeText", payload: { piece, after: null } },
      ...Annotate.toExisting(at(2, "B"), b.referent, undefined, { subject: a.referent, relation: father.relation }),
      ...Annotate.toExisting(at(6, "C"), c.referent),
    ]);

    const relations = [father.relation, parent.relation, child.relation];
    await retain([a.referent, b.referent, c.referent, ...relations].map((id): Target => ({ kind: "referent", id })));
    const queries = [...Relations.queriesOf(relations), ...Relations.mentionQueriesOf([b.referent, c.referent])];
    for (const query of queries) session.watch(query);
    await settle();
    const linkIds = [...new Set(queries.flatMap((query) => session.answer(query) ?? []))];
    await retain(linkIds.map((id): Target => ({ kind: "link", id })));
    const links = Referents.linksOf(session, linkIds);
    // The chain to the subject grows as each stream arrives: the text chunk, then its document, then its referent.
    for (let round = 0; round < 3; round++) await retain(Relations.subjectChain(session, links));

    const edges = RelationGraph.edges(Relations.sourcesOf(session, links));
    expect(edges.map((edge) => Relations.describe(session, edge))).toEqual(["Aさん -(父親)-> Bさん", "Bさん -(子)-> Aさん"]);
    expect(Relations.edgesOf(b.referent, edges).map((edge) => edge.kind)).toEqual(["derived", "stated"]);
    expect(Relations.labelOf(session, undefined)).toBe("未定");
    const mentions = RelationGraph.mentions(Relations.sourcesOf(session, links));
    expect(mentions.map((edge) => Relations.describe(session, edge))).toEqual(["Aさん -(言及)-> Cさん"]);
    expect(Relations.subjectOfChunk(session, a.chunk)).toBe(a.referent);
    const memo = Annotate.newMemo(workspace, { title: "メモ" });
    await run(memo.steps);
    await retain([{ kind: "textChunk", id: memo.chunk }, { kind: "document", id: memo.document }, { kind: "referent", id: memo.memo }]);
    expect(Relations.subjectOfChunk(session, memo.chunk)).toBeUndefined();
    expect(Relations.states(links, a.referent, father.relation, b.referent)).toBe(true);
    expect(Relations.states(links, b.referent, father.relation, a.referent)).toBe(false);

    // Once the text that mentions Cさん moves into the memo, the memo is its subject: the chain follows the move.
    const moveId = MoveId.generate();
    await run([{
      target: { kind: "textChunk", id: a.chunk },
      kind: "beginMoveOut",
      payload: { moveId, from: { piece: piece.id, offset: 4 }, to: { piece: piece.id, offset: 6 }, target: memo.chunk, after: null },
    }]);
    for (let round = 0; round < 3; round++) await retain(Relations.subjectChain(session, links));
    const moved = RelationGraph.mentions(Relations.sourcesOf(session, Referents.linksOf(session, linkIds)));
    expect(moved.map((edge) => Relations.describe(session, edge))).toEqual(["メモ -(言及)-> Cさん"]);
  });
});
