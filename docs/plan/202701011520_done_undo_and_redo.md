# Undo and redo

## Intent

Let a user take back what they did in a memo or in the details of a referent, and do it again, by Ctrl+Z and Ctrl+Shift+Z. It covers what only this client knows yet, such as a draft, as well as what the server has accepted. The browser's own undo is off in the editable text, and nothing takes its place yet.

```text
operation ─▶ flow ─▶ its events, as predicted ─▶ revert of each, last first ─▶ undo: a flow of ordinary commands
                                                                                 └─ its events ─▶ … ─▶ redo
```

## Decisions

### Reverting an Event

- **Each entity defines, by the kind of each event, the commands that take it back,** from the event and the state before it. The event tells what happened, where the command only asked for it: `restoreRange` passes over characters that are not removed, and only its event has those that were.
- **It gives commands and not events,** as an event is what an aggregate accepted. Commands are authorized, checked and handled against the present.
- **The definition is beside the entity, and the types ask for every kind of event.** It is given to the combined entity and not to a part, as the command often belongs to another part: `restore` is handled by the deleted one. `[]` tells that there is nothing to take back, as of a text chunk that no block shows, and `undefined` that it cannot be, as of a promotion. The creation of a section is `[]` too, as the section goes with its embed.
- **Redo has no definition of its own.** An undo leads to events too, and reverting those is the redo.
- **The name is `revert`,** as an inverse is a term of relations.

### Whether It Still Can Be

- **`handle` decides,** so the rule holds for what other clients did meanwhile, and the client tells it from the prediction. A command that sets a value takes an optional `from`, and is refused with `changedSince` when the value is another by now, as `assign` of an assignment does.
- **What is sent are the commands that lead to events in the prediction,** each on the state after those before it. When an undo has none, the operation is dropped from the stack and the one before it is tried.
- **One function tells them, for an undo and for the history alike.** What `Restoring` finds out by itself goes to the commands: which characters are still removed, where a block goes, whether it or its text chunk is there already, and whether an annotation is still deleted. It keeps choosing the commands for a part of the diff, and whether that part has a place in the body that shows, which no aggregate knows alone.

### Commands

| New command | What | Why |
| --- | --- | --- |
| `document.restoreBlock` | Puts a block after the last of `previous`, the blocks that were before it, that is still there | The block right before it may be gone. It is the rule of `Restoring.block`, which then uses this |
| `referent.restoreAsPartOf` | Restores a section whose embed was restored, for the system alone | See below |

- **`removeRange` takes spans, as `restoreRange` does,** in place of the two ends, between which it took what others typed at the same time too. Edits made at the same time are all to be kept. It names just what the user saw, so the event predicted is the one stored but for what others removed first, and the command made from it to take it back stays right.
- **`rangeRemoved` has the spans that were removed,** and the form with two ends is not read any more. Nothing is in use yet, so no stored event has to be kept; the data of a local worker from before is to be deleted.
- **Removing what is removed already is accepted, and leads to no event.** Two users may remove the same text at the same time, and neither is to be told of a rejection.
- **The section comes back by a process, as it goes.** Removing an embed deletes its section by a process, whose event may reach the client after the undo was asked for, so a client that restored the section by itself could miss that. `restoreBlock` gives an event of its own, `blockRestored`, which the process answers.
- **`restoreBlock` is authorized and checked as `addBlock` is,** as it can name any block.

### What Only the Client Knows

**An undo always sends the reverting commands,** whatever the server knows of the operation, so there is one way for all:

- **A draft is committed first, and a held flow is sent first,** as by anything else that the user does. What is held or waiting is in the prediction already, and commands arrive in order, also after being offline.
- **A rejected operation is passed over,** as the prediction does not have it. The buttons on the rejection discard it or send it again.
- **An undo whose operation is rejected after it was sent is discarded with its rejection,** which is not told, as that of the operation is.

What was undone is thus sent all the same, and stays in the history. Withdrawing what was not sent yet would spare that, but takes a second way to undo and to redo, and a draft is sent after a short pause anyway.

### Planning Apart from Applying

Whether an undo is to be confirmed first is not decided, such as Ctrl+Z three times, a look at what would change, then Enter. So that either can be tried without changing what is below the keys, an undo is planned, then applied.

- **A plan is a value:** how many operations to go back, or forward, from where the stack is. From it follow the commands of each, which are passed over, and the state after all of it. Making one sends nothing and changes neither the session nor the stack.
- **The state after is predicted from the replicas without changing them,** and read by `view` and `pieceText` as the present is, so the diffs there are can show the one against the other.
- **Applying works the plan out again from the present,** as do the changes that arrive while one is open, so what is applied is what was shown last, or what is right by now.
- **Each operation taken back is a flow of its own,** also when several are applied at once, so the events are the same with and without confirming.
- **Without confirming, the keys plan one operation and apply it at once.** With it they would lengthen and shorten an open plan, Enter would apply it, and Escape or an edit would drop it. This change builds only the former.

### What an Undo Takes Back

- **The flows of this client, one at a time, the latest first.** No more than 100 are kept in a stack.
- **There is one stack for each outermost body: a memo, or the referent of the detail panel.** What counts is where the user did it, and not what it changed: annotating, and a relation edited in a tooltip over a memo, belong to the memo. Topics are shared by memos, so undoing in one must not take back what was written in the details of a topic.
- **A commit of a draft becomes one flow,** so that text replaced by other text comes back at once.
- **A referent made along with an annotation goes with it only while it is untouched:** nothing but the flow wrote in its details, it has no other alias, and no other link is known. Otherwise only the annotation goes. This is a best effort, and a deleted referent can be restored.
- **Of what a flow creates, only the creation is reverted,** and not what the flow put in it.
- **Restoring from the history is a flow like any other,** and can be undone. What the history offers stays computed from the diff, as an entry joins many events and what is chosen is a part of the diff.
- **The value that comes back is the one that the user saw.** When another user set it at the same time and was first, theirs is not what comes back, which is rare enough to be accepted.
- **Left out:** roles, workspaces, adding a memo, promotion, and moving text, which has no UI.

### After the Page Is Loaded Again

- **The stacks are kept in `sessionStorage`, by user,** so they last while the tab does, and each tab has its own. What is kept of an operation is its flow, the reverting commands, and the IDs of the referents and the pieces that it made, and none of the text typed. Signing out clears them.
- **It needs no events of the past,** as the reverting commands were made when the operation was done.
- **Only what was sent is kept,** as the client loses what was waiting when the page is closed. Whether one that was being sent got there is told by the prediction, as for any other.
- **The streams of the next operation to undo and to redo are retained,** as the page may show none of them, such as those of a removed section. Until they are read, the keys wait for them.
- **Not from another device, or once the tab is closed.** That would take reading the operations of a user back from the server, with the states before them, and what was done long ago is taken back from the history.

### What the Events Tell

- **The metadata of a command gets `reverts`, the ID of the flow that it takes back,** and the bus copies it to the events. What is there cannot tell it: `correlationId` is the undo's own flow, by which its commands are sent again or discarded together, and `causationId` of an event is its command, by which a replica finds what was confirmed.
- **A redo names the flow of the undo,** so the way back to the first operation can be followed, one flow at a time. The events of the flow named are in the streams of those that revert it, by their `correlationId`. What a process did is correlated to the event that it answers, and is found from there.
- **It is what the client says, and only to be shown.** The server does not check it, as a flow may span streams, and nothing is decided by it.
- **Every undo leaves its trace,** as each is sent.
- **The tree of what was done follows from it without a field of its own.** The ID of a command has the time that the client made it, so the operations of a user can be gone through in order: one without `reverts` goes on from where the user was, and one with it moves there. It is a guess only where the user went between tabs, or between a memo and the detail panel, as no event tells the stack.
- **Reading a whole tree needs an index of the events by flow,** as an operation may have changed only streams that the history of the body leaves out, such as a relation. It can be built from the stored events later, so it is not part of this.
- **The history does not show any of it yet.** An entry joins an edit and its undo made soon after, so how it would tell of them is to be decided.

### Keys

- **Ctrl+Z, and Ctrl+Shift+Z or Ctrl+Y,** with Cmd on a Mac, act on the stack of the body that has the focus, its popovers included, or had it last while nothing has it, as an operation may take away what did. An input field keeps the undo of the browser.
- **They work whenever the user may write,** also while the text is only read, as annotating does, but not while a past body is shown in place of the body.
- **The caret goes to what changed,** which is scrolled into view.

## Steps

1. [x] `DomainEntity.revertible`, `revert` of an aggregate, and `reverts` in the metadata, in `@/shared`.
2. [x] `revert` of a link, with `from`.
3. [x] `revert` of a referent, with `from` for its label.
4. [x] `removeRange` by spans, also for an edit, and `revert` of a text chunk.
5. [x] `restoreBlock`, its policy and check, the process for its section, and `revert` of a document.
6. [x] The commands that lead to events in the prediction, and `Restoring` on them.
7. [x] A commit of a draft as one flow.
8. [x] The client session: the reverting commands of a flow, and `reverts`, kept when a flow is sent again.
9. [x] The stacks, each provided by its outermost body, which every operation in it is put on, and the plan of an undo and its applying.
10. [x] The stacks in `sessionStorage`.
11. [x] The keys and their guides, which apply a plan at once, also in a draft.
12. [x] The caret after an undo and a redo.
13. [x] The names of the new commands in `describeOperation`, the glossary, the architecture, the requirements and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | For every kind of event that can be reverted, handle a command, revert its event, then revert that | The state shown is as before, then as after the command | Pass (steps 2–5, the specs of each entity) |
| T2 | Rename, have another client rename, then undo | The name of the other client stays | Pass (step 9, `createUndoStacks.spec.ts`) |
| T3 | Type a text, have another client type inside it, then undo and redo | The text of the other client stays throughout | Pass (step 9, `createUndoStacks.spec.ts`) |
| T4 | Annotate a typed text, undo twice, redo twice | The text and its annotation are back, under their IDs | Pass (step 9, `createUndoStacks.spec.ts`) |
| T5 | Remove a section and undo before the server answers, on both servers | The section is back with its text, and not deleted | Pass (steps 5 and 9, `createUndoStacks.spec.ts`, `durableObjects.spec.ts`) |
| T6 | Restore a block by someone who may not write there, or with a text chunk of another document | Refused | Pass (step 5, `Policy.spec.ts`, `Checks.spec.ts`) |
| T7 | Offline, type, undo and redo, then undo and go online | The text shows and goes each time, and is gone at the server too | Pass (step 9, `createUndoStacks.spec.ts`) |
| T8 | Undo an operation while it is being sent, which the server then rejects | Only the rejection of the operation is told, and discarding it leaves nothing | Pass (step 8, `ClientSession.spec.ts`) |
| T9 | Undo after a rejected operation | It is passed over, and the one before it is taken back | Pass (step 9, `createUndoStacks.spec.ts`) |
| T10 | Annotate with a new topic, write in its details, then undo in the memo | The annotation goes, and the topic stays | Pass (step 9, `createUndoStacks.spec.ts`) |
| T11 | In the browser, press the keys in a memo, in its tooltip and in the detail panel | Each takes back what was done there | Pass (step 11, `undo.e2e.ts`) |
| T12 | In the browser, press them in a draft, and during IME composition | The draft goes and comes back; the composition is left alone | Pass (step 11, `undo.e2e.ts`) |
| T13 | In the browser, press them in an input field | The browser's own undo acts | Pass (step 11, `undo.e2e.ts`) |
| T14 | Undo and redo an accepted operation, then read the stored events, on both servers | Those of the undo name the flow of the operation, and those of the redo that of the undo | Pass (steps 1 and 9, `createUndoStacks.spec.ts`, `durableObjects.spec.ts`) |
| T15 | Do A, B and C, undo twice, do D, undo it, redo it, then do E, and go through the stored events by the time of their commands | They give the tree: B on A, C on B, D on A, E on D | Pass (step 9, `createUndoStacks.spec.ts`) |
| T16 | Plan three undos over accepted, waiting and rejected operations, and drop the plan | The state after is that of applying it, and the session, the stack and the server are as before | Pass (step 9, `createUndoStacks.spec.ts`) |
| T17 | Plan two undos, have another client change what one of them takes back, then apply | That one is passed over, and the other applied | Pass (step 9, `createUndoStacks.spec.ts`) |
| T18 | In the browser, type, annotate and remove a section, load the page again, then undo all and redo all | Each is taken back and done again, and another user who signs in has nothing to undo | Pass (step 11, `undo.e2e.ts`, and by user in `createUndoStacks.spec.ts`) |
| T19 | Remove a text in which another client types at the same time, then undo | What the other client typed stays throughout | Pass (step 9, `createUndoStacks.spec.ts`) |
| T20 | Restore text, a block, a section and an annotation from the history, then undo each | As the specs there are have it, and each is taken back | Pass (step 9, `createUndoStacks.spec.ts`) |
| T21 | Two clients remove the same text at the same time, on both servers | It is gone, neither is told of a rejection, and nothing stays pending | Pass (step 4, `ClientSession.spec.ts`, `durableObjects.spec.ts`) |
| T22 | `pnpm lint`, `pnpm test`, `pnpm test:storybook`, `pnpm test:e2e` | All pass | Pass (618 specs, 4 stories, 125 e2e) |

## Pending Checks

None.
