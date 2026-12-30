# Compose shared styles as components

## Intent

A look that several elements share is held in a string variable that each of them puts in its `class`. Make each a
component named `StyleXxxxx`, given through `as`, so that a look is composed the way behavior already is, and near
copies of one look become one.

## Decisions

- **A style component adds its classes and nothing else,** and hands the rest on through `Polymorphic`. It has the tag
  that it is usually for as its default. The classes of the caller win over its own, as `cn` merges them.
- **It goes first in `as`,** as in `as={[StyleIconButton, Button]}`, so that its classes win over those that a component
  after it has of its own, such as `Popover.Content`, and lose to the caller's. An element with no behavior of its own
  is the style component itself, as in `<StyleSelect>`.
- **Each is written as JSX,** not made by a factory from a string, so that the lint rule for classes reads it.
- **Copies that differ by a trace become one.** The bordered buttons differ in size, which stays with the caller, and in
  how faint they are while disabled, which becomes the same.
- **A string used by one element stays,** as it shares nothing.
- **`levelClass` stays a string.** It is on every run of a text, where a component more for each would cost, and is a
  part of how `levelColumns` works rather than a look.

## Steps

1. [x] The icon button.
2. [ ] The bordered buttons and the select.
3. [ ] The toolbars, the focused group, and the small buttons on a rejected edit.
4. [ ] The rows of a body, the box of a text, and the rows of the history.
5. [ ] The architecture.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| 1 | Run the unit tests, the stories and the browser tests | All pass | |
| 2 | Compare the classes of every element of the pages opened by the browser tests, before and after | Only the classes named in the decisions differ | |

## Pending Checks

None.
