# Subscriptions

A client receives the events only of the streams its screen shows, in place of every stored event. A component that shows an aggregate asks for it through a context, and the client session subscribes while at least one component asks. IDs that no stream leads to, such as the links on a section, come from watched lookups on the server, and the components then ask for the streams of the IDs they get. The server checks that the actor may read a stream each time it delivers events of it.

```text
<SubscriptionProvider session>
  ClientPane ── useAggregate(access:w) ── useWatch(referentsOf w) ── useAggregate(referent:…)
  SectionView ── useAggregate(section:s) ── useWatch(linksOfSection s) ── useAggregate(link:…, referent:…)
  ReferentTip (open) ── useWatch(linksFrom r) ── useAggregate(document:…, section:…)
        │ retain / release (counted per stream)
ClientSession ──subscribe / unsubscribe / watch──▶ server: deliver what the actor may read, from the last delivered version
```

## Steps

- [x] Domain:
  - `canRead` in the policy: a user reads a stream when they hold viewer or above on its ID.
  - A discovery index (`readModel/DiscoveryIndex`) that answers queries by ID:
    - `linksOfSection`: the links whose text source starts in a piece the section places.
    - `linksFrom` and `linksTo`: the links from or to a referent or document.
    - `referentsOf`: the referents whose parent is a workspace.
    - `sectionsOfPiece`: the sections that place a piece.
- [x] Server: a subscription hub (`Subscriptions`) over the store, with connections that subscribe to streams from a version, unsubscribe, watch queries and unwatch them.
  - Each delivery is checked with `canRead` and starts after the version last delivered to that subscription. Events withheld from an actor are sent once the actor may read them.
  - A watch is answered again after each stored event, filtered by `canRead`, and sent when its answer changes.
  - Events of a section carry the text of the pieces placed by `rangePlaced`, since those pieces were written in another section.
- [x] `LocalServer`: `connect(actor, deliver)` gives a connection to the hub. `dispatch` stays for the seed, and `follow` stays for the server's event log.
- [x] `ClientSession`:
  - `retain(target)` and `watch(query)` return their release, and are counted per stream and per query.
  - A stream is subscribed while it is retained, while it has pending commands, and for a grace period after both end.
  - A stream that is subscribed again resumes after the version of its kept replica.
  - Subscription messages wait for the latency, and while offline, as commands do.
- [x] Web components: `SubscriptionProvider`, `useAggregate(s)` and `useWatch`. `ClientPane`, `SectionView`, `ReferentTip`, `ReferentDetail` and `AnnotatePanel` ask for what they show. The lookups of `Referents` read the IDs they are given, in place of scanning every stream the client knows.
- [x] Tests and documents: specs of the index, the hub and the session. An e2e test checks that a pane does not receive the streams it does not show. Then the architecture document, TODO and the glossary.

## Decisions Made in This Plan

- **Screens decide what is read.** A component retains what it renders, and releases it when it is disposed. Nothing else decides which streams a client holds.
- **Releasing is delayed:** a stream stays subscribed for a grace period after its last release (3 seconds, 0 in tests). Scrolling a section out of view, or closing a tooltip, does not resubscribe right away. The replica is kept after unsubscribing, so subscribing again resumes from its version.
- **A stream with pending commands stays subscribed,** so the client learns whether they were accepted. A new stream that the client creates, such as the referent of a new annotation, is subscribed when its first command is submitted.
- **Tooltips read the details on demand:** a mark retains its referent when it is rendered, and an open tooltip retains the details and shows a loading state until they arrive.
- **Read permission is checked at delivery, not only at subscribe:**
  - A stream not created yet can be subscribed to. Its events reach the subscriber once the subscriber may read them.
  - A revoked reader gets no further events.
  - Delivery resumes from the last delivered version, so a replica never sees a gap.
- **Watches return IDs, never states:** the client subscribes to the streams of the IDs. The answers are filtered by `canRead` and recomputed after every stored event, which is enough for the prototype.
- **The referent list of a pane is `referentsOf` its workspace,** which leaves out comments, since their parent is a document. Comments are reached from their spans, as now.
- **Mentions are read in the sections that place their piece,** found by `sectionsOfPiece`. A text end's recorded section is for access control, so reading does not rely on it.

## Out of Scope

- A network transport: the hub's messages are the ones a WebSocket will carry, but the prototype keeps them in the page.
- Watches that are not recomputed after every event, and paging of large answers.
- Evicting kept replicas from memory.
