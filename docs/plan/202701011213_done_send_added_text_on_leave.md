# Send a Text Just Added as the Focus Leaves It

## Intent

A text just added is to reach the server once, where its writer left it. Each step of it in or out of sections is a flow of its own now, so the history fills with sections made and given up. The client therefore keeps the text and its sections to itself, shown by prediction, and sends them in one flow.

## Decisions

- **Held by the client session:** a held flow is predicted like a sent one, so that the body shows it without a case of its own. One flow is held at a time.
- **A move replaces the held flow** by one that adds the text at its new place, so nothing of the places it passed is sent.
- **Sent as the focus first leaves the text.** Its toolbars count as part of it, as the buttons that move it are there. A page that closes the body sends it too.
- **Sent by the first characters too,** as any command sends the held flow before itself, which keeps commands in order. Waiting for the focus to leave would keep a long text from being stored, and the arrow keys stop moving the text by then anyway.
- **One left empty is sent,** as it was put there on purpose. Backspace in it drops it, and the server never learns of it.
- **An empty text that was sent before is moved the same way:** its removal is held with the text that takes its place, so the buttons need no case of their own.

## Out of Scope

- Showing a held text to other viewers, which belongs to the draft layer in the TODO.

## Steps

1. [x] Hold a flow in the client session: predicted, then sent, or dropped without a trace.
2. [x] Compute the moves of `Nesting` from where the text is, so that a text that is not sent yet is moved without a removal.
3. [x] Hold a text just added, a section's first included, and send it as the focus first leaves it.
4. [x] Update the glossary, the architecture and the TODO.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| T1 | Specs of the client session: hold a flow, replace it, send it, drop it, and submit another command while one is held | Only the flow held last reaches the server, before the other command, and a dropped one leaves nothing | Pass (step 1) |
| T2 | Specs of `Nesting` | The places that a text goes through are as before, for a text sent and for one that is not | Pass (step 2) |
| T3 | In the browser, add a text, move it by the arrow keys in and out of sections, and watch the requests | No command is sent until the focus leaves the text, then one flow that adds it at its last place | Pass (step 3) |
| T4 | In the browser, press Backspace in a text just added | It goes, and no command is sent | Pass (step 3) |
| T5 | In the browser, write in a text just added in a section, then reload | The section and the text are there | Pass (step 3) |
| T6 | `pnpm lint`, the specs and `pnpm test:e2e` | All pass | Pass: 569 specs and 108 browser tests, in one run (step 4) |

## Pending Checks

None.
