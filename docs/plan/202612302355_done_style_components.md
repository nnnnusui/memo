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
  how faint they are while disabled, which becomes the same. The actions on a failed read take the look of those on a
  rejected edit, which draws the same while they are small.
- **What one element uses is written in its JSX,** as neither a string variable nor a style component of its own has
  anything to share.
- **`levelClass` stays a string.** It is on every run of a text, where a component more for each would cost, and is a
  part of how `levelColumns` works rather than a look.

## Steps

1. [x] The icon button.
2. [x] The bordered buttons and the select.
3. [x] The toolbars, the focused group, and the small buttons on a rejected edit.
4. [x] The rows of a body, the box of a text, and the rows of the history.
5. [x] The architecture.

## Test Cases

| ID | Procedure | Expected | Result |
| --- | --- | --- | --- |
| 1 | Run the unit tests, the stories and the browser tests | All pass | Passed: 540, 4 and 87 (steps 1 to 4) |
| 2 | Compare the classes of every element of the pages opened by the browser tests, before and after | Only the classes named in the decisions differ | Passed: of 270, 5 are gone and 1 is new, all from the merged copies (steps 1 to 4) |

## Pending Checks

None.
