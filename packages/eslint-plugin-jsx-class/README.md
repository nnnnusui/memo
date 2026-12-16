# JSX Class Plugin

A local ESLint v9-compatible Oxlint plugin written in strict TypeScript.
Build it before running Oxlint: the config loads emitted ESM JavaScript from `dist/index.js`,
and package exports include generated declaration files. Generated output is ignored by Git.
The repository builds it in `pnpm lint` and loads it for the TSX of `@/web` from [packages/web/.oxlintrc.json](../web/.oxlintrc.json).

## Rules

### `jsx-class/format` (recommended)

Combines class, attribute, and optional arrow-body formatting in a single coordinated rule:

1. Normalize every safely fixable boolean variant in each class expression.
2. Sort and group the normalized classes, deciding inline/multiline output from their final length.
3. Lay out attributes using that final class text.
4. Optionally wrap multiline JSX arrow bodies using the final JSX text, including JSX that only
   became multiline during steps 1–3.
5. Apply the resulting edits and any missing helper import together, once per file.

It accepts the union of the options documented below. Shared options such as `functionName`,
`classAttribute`, and `indent` apply to all operations. Nested JSX edits are retained, helper imports
are deduplicated, and unsafe changes still produce specific review diagnostics.
Fixable diagnostics highlight the affected JSX/attribute ranges rather than the entire program.
Each diagnostic offers the same coordinated file fix so applying any one still completes all
safe formatting operations in one invocation.

```ts
"jsx-class/format": ["warn", {
  maxClassLength: 100,
  functionName: "cn",
  importSource: "@/web/fn/cn",
  arrowBodyParens: "multiline-new-line",
  nestedTags: "new-line",
}],
```

The repository uses this rule instead of enabling the three individual rules together.
Do not enable them alongside `format`: overlapping fixes would defeat the coordinated behavior.
The individual rules remain available for users who only need one operation or separate severity
levels; their overlapping fixes may still require multiple invocations.

`arrowBodyParens` defaults to `"off"` for backwards compatibility. Set it to
`"multiline-new-line"` to place parentheses around multiline JSX element/fragment arrow bodies,
with the JSX and closing parenthesis on separate lines. The shared `indent` option controls
indentation. Single-line bodies and block bodies are unchanged. Existing parentheses are reused.
Literal/template values and JSX text are preserved; comments between existing parentheses and
the body require manual review. This option applies to JSX arrow bodies everywhere, not just
inside JSX expression containers. The repository enables it.

`nestedTags` defaults to `"off"`. Set it to `"new-line"` to put a tag that directly follows the
opening tag of a multiline element, or directly precedes its closing tag, on its own line, one
indentation deeper. Only adjacent tags move, since whitespace between tags on one line is rendered.
A last tag after text on its line stays. The repository enables it.

### Conflicting and overlapping rules

Oxlint rule configuration order does not establish a formatting pipeline. This rule returns one
atomic file-level fix, so any other fixer editing the same file can overlap it. The following
are the principal overlapping rules (including equivalent aliases from other plugins):

| Rules | Interaction / recommendation |
| --- | --- |
| `jsx-class/class-format`, `jsx-class/prefer-data-variants`, `jsx-class/jsx-attributes` | Already included; do not enable alongside `format`. |
| `@stylistic/jsx-wrap-multilines`, `react/jsx-wrap-multilines` | Overlap arrow-body parentheses; disable when using `arrowBodyParens`, or configure `arrow: "ignore"` if other contexts are needed. Fixes in those other contexts can still overlap the file-level fix. |
| `@stylistic/jsx-first-prop-new-line`, `@stylistic/jsx-max-props-per-line`, `@stylistic/jsx-closing-bracket-location` | Overlap opening-tag layout; disable or align options, without assuming single-pass composition. |
| `@stylistic/jsx-sort-props`, `react/jsx-sort-props` | May reorder `class` away from the configured position; disable or exclude the affected ordering. |
| `@stylistic/implicit-arrow-linebreak`, `@stylistic/jsx-curly-newline`, `@stylistic/jsx-indent`, `@stylistic/jsx-indent-props`, `@stylistic/indent` | Can disagree with arrow/body/tag indentation or line breaks; align indentation and options. |
| `no-extra-parens`, `@stylistic/no-extra-parens` | Can remove the required JSX parentheses; disable the rule for JSX or configure its JSX exclusion. |
| `@stylistic/quotes`, `@stylistic/comma-dangle`, import insertion/order rules | Compatible output settings may coexist, but fixes on unrelated existing violations can still overlap the atomic fix and require another invocation. |

Matching stylistic indent/quotes/comma options are regression-tested with already formatted
surrounding code. The single-pass guarantee covers this rule's coordinated operations, not all
independent fixers or manual-review diagnostics.

### `jsx-class/class-format`

Sorts static Tailwind classes and, above `maxClassLength`, formats them as grouped multiline
arguments to a helper. At exactly the threshold, classes remain inline.
The threshold counts the joined class string's JavaScript `length`, **not** JSX, indentation,
quotes, helper syntax, or dynamic arguments. An indivisible utility longer than the threshold
stays intact on its own line.

```tsx
<button class={cn(
  "pointer-events-auto cursor-pointer",
  "w-64 h-12",
  "px-4 bg-base border border-main/30",
  "flex items-center gap-2",
  "font-semibold text-main data-[active]:text-accent",
)} />
```

Options:

| Option | Default | Meaning |
| --- | --- | --- |
| `maxClassLength` | `100` | Maximum inline class-string length and target length of each group line |
| `functionName` | `"cn"` | Local helper identifier recognized and emitted |
| `importSource` | unset | Module for a missing named helper import; required for automatically introducing a helper when no suitable import exists |
| `groups` | `defaultGroups` | Ordered `{ name, patterns }` groups; patterns are regular-expression strings matched against the base utility |
| `unknownClasses` | `"preserve"` | `"preserve"` keeps unknown classes as ordering barriers; `"last"` puts them last, retaining order; `"alphabetical"` sorts them alphabetically at the end |
| `indent` | `2` | Indentation width |
| `classAttribute` | `"class"` | JSX attribute to inspect |

The first matching group/pattern wins. Equal-rank utilities keep their original relative order;
variants sort lexically within a rank, with unprefixed utilities first.
Variants (including arbitrary variants), negative prefixes, and important markers are excluded
when matching group patterns, but preserved in output. Patterns should be anchored.
Different groups become separate helper arguments. Long groups wrap between utilities.

The defaults are adapted from the property order in
[nnnnusui/homepage's Stylelint config](https://github.com/nnnnusui/homepage/blob/main/.stylelintrc.yml):
`all-and-interact`, `self-position`, `self-design`, `child-position`, and `child-design`.
This is a curated Tailwind mapping, not a CSS compiler: custom theme utilities and ambiguous
arbitrary values may require project-specific patterns. Import `defaultGroups` from `./dist/groups.js`
to extend or replace the defaults.

```ts
"jsx-class/class-format": ["warn", {
  maxClassLength: 100,
  functionName: "cn",
  importSource: "@/web/fn/cn",
  groups: [
    { name: "interaction", patterns: ["^pointer-events-", "^cursor-"] },
    { name: "layout", patterns: ["^flex$", "^items-", "^gap-"] },
    { name: "design", patterns: ["^p-", "^bg-", "^text-"] },
  ],
  unknownClasses: "preserve",
}],
```

#### Fix safety

- Static strings and expression-free templates are supported. Dynamic helper arguments remain
  in place; static runs are never sorted across them.
- Comments and malformed bracket syntax are left alone.
- Utilities with overlapping Tailwind merge precedence are not automatically reordered if doing
  so changes the utilities surviving `tailwind-merge`. Introducing a helper is also refused if
  merging would drop existing classes. Such cases produce a review diagnostic.
- This safeguard assumes the configured helper has conventional clsx/Tailwind-merge semantics.
  Helpers with custom merging behavior require manual review; the rule cannot inspect arbitrary
  implementation or theme-specific merge configuration.
- A helper is introduced only when an unshadowed named import is available, or an import can be
  inserted without colliding with an existing binding/import. Import aliases must be configured
  as `functionName`; automatic insertion assumes the export has that same name.
- Multiline dynamic arguments and unsafe helper bindings produce diagnostics without fixes.

Review diagnostics include the specific cause: utilities removed/restored by the proposed merge
order (and the proposed class order), a missing/conflicting runtime helper binding, or a multiline
dynamic argument. For example, sorting `text-xs leading-snug` to `leading-snug text-xs` causes
`tailwind-merge` to drop `leading-snug`; the rule reports that utility instead of silently changing
line-height behavior. Adjust the configured order or choose an equivalent combined utility such
as `text-xs/snug` when that reflects the intended design.

### `jsx-class/prefer-data-variants`

Reports conditionals, logical expressions, class objects, interpolated templates inside class
expressions, state branches in locally defined class helpers, and `classList`.
Noncomputed member names (for example, `Resizable` in `styles.Resizable`) are not resolved as
local variables or helpers; computed member expressions are still inspected.
These diagnostics deliberately have no automatic fixes: generating
attribute names or moving expressions can change evaluation and behavior.

Boolean states use presence variants, with `not-data-[name]:` for the false state.
Other states use equality variants:

```tsx
<button class="data-[active]:text-accent not-data-[active]:text-main data-[kind=error]:text-red-400"
  data-active={active()}
  data-kind={kind()}
/>
```

The rule does **not** rewrite boolean attribute serialization. The UI framework is responsible for
adding/removing attributes. Boolean literals, negation, comparisons and explicit boolean attributes
can be recognized syntactically; arbitrary TypeScript types cannot be inferred by the JS plugin API.
Unknown `data-[name=true]` / `data-[name=false]` comparisons are diagnosed as boolean syntax.
Explicit string attributes such as `data-kind="true"` remain equality variants.
Static class literals and helper arguments automatically fix boolean `=true` to presence and
`=false` to negated presence, preserving stacked variants and inverting existing `not-` variants.
The corresponding attribute is left unchanged. Literals in referenced helpers/constants outside
the class attribute are diagnostic-only, since they may be shared by other consumers.

Options: `classAttribute` (default `"class"`) and `booleanAttributes` (default `[]`), an array of
attribute names with or without the `data-` prefix for boolean states that cannot be inferred.
Known non-boolean attributes using presence variants are reported. Arbitrary calls/member
expressions with no syntactic type information are not guessed.

### `jsx-class/jsx-attributes`

Layout review diagnostics point to each blocking attribute and include its name, source position,
and expression type for multiline values that cannot be safely reindented. Both this rule and
`jsx-class/format` explain the manual action needed; unsafe attribute-layout fixes remain disabled.
Multiline expression attributes such as `style={{ ... }}` are reindented automatically when their
line breaks occur only between tokens. Multiline string/template tokens and embedded JSX remain
protected so formatting cannot change their values or rendered whitespace.

- A tag with only `class` keeps `class` next to the tag name, even for multiline helper calls.
- With multiple attributes, `class` comes first. A single-line class remains next to the tag name;
  a multiline class starts on the next line. Other attributes each occupy one line.
- Tags with spread attributes are excluded from **attribute layout**, but class-content formatting
  still runs independently.
- Dynamic class expressions, including `p.class`, identifiers, and calls, also move first.
  This intentionally changes relative expression evaluation order: attribute expressions,
  getters, and helpers are expected to be side-effect-free. Top-level JSX spreads exclude layout;
  object spreads inside an attribute expression do not.
- Comments and multiline values that cannot be safely reindented remain excluded from fixes.

Options:

| Option | Default |
| --- | --- |
| `classAttribute` | `"class"` |
| `functionName` | `"cn"` |
| `indent` | `2` |
| `classFirst` | `true` |
| `singleClassAttribute` | `"inline"` (`"newline"` also supported) |
| `multipleAttributes` | `"class-inline-when-single-line"` (`"newline"` also supported) |

When using individual rules, keep `classAttribute`, `functionName`, and `indent` consistent.

## Running

```sh
pnpm --filter @/eslint-plugin-jsx-class build
pnpm exec oxlint packages/path/to/component.tsx
pnpm exec oxlint packages/path/to/component.tsx --fix
pnpm exec vitest run packages/eslint-plugin-jsx-class/src/plugin.spec.ts
```

Run the build after installing dependencies on a clean checkout. During plugin development, use
`pnpm --filter @/eslint-plugin-jsx-class build --watch`, and restart the Oxc language server
after rebuilding so its cached plugin modules are reloaded.
The integration suite builds the plugin in a `beforeAll` hook, including when invoked from the root.
`lint:ts` checks the implementation and tests without emitting files.

The tests invoke the installed Oxlint binary rather than mocking its AST or fixer APIs.
Coordinated-rule tests execute exactly one `--fix` process and assert that a second invocation makes
no further changes. They cover simultaneous variant/class/layout changes, multiple tags/imports,
nested JSX, custom options, CRLF, spread exclusions, review-only cases and stylistic indentation.
Legacy individual-rule tests retain bounded multi-pass checks for backwards compatibility.
Unrelated lint rules may still have their own fix conflicts; the single-pass guarantee covers
safely fixable JSX class/data/attribute formatting performed by `jsx-class/format`, not arbitrary
other rules or existing review-only diagnostics.
The repository enables warnings, so existing TSX may need migration before commands using
`--deny-warnings` pass. Existing application files are not bulk-reformatted by this package.
