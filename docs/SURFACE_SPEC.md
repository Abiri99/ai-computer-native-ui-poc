# Surface spec, version 1

A **surface** is one screen described as JSON. The app renders it with native React Native views. It never runs code from the file: everything interactive is expressed as data (state, conditions and typed actions).

```jsonc
{
  "version": 1,                 // required
  "id": "tasks",                // required; state is kept while the id stays the same
  "title": "Today",             // shown in the dev panel
  "stateVersion": 1,            // change it to discard the running state and load "state" again
  "layout": "scroll",           // "scroll" (default) or "fixed"
  "theme": { ... },             // optional, see Theme
  "state": { ... },             // initial local state (any JSON)
  "root": { "type": "stack", ... }
}
```

## Paths, templates and values

- **Paths** read or write data: `state.tasks`, `state.tasks.0.title`, `item.done`. Inside a `list` or `board` template you also get the item variable (`item` by default, or the list's `as`), `index` (0-based, read-only) and, when grouped, `group.key` / `group.count` (read-only).
- **`screen`** (read-only, everywhere): `screen.width`, `screen.height` (points), `screen.size` (`compact` under 700 pt wide, else `regular`), `screen.orientation` (`portrait`|`landscape`). Use it in `visible` to switch layouts, e.g. an inline sidebar when `screen.size` is `regular` and a `drawer` otherwise.
- **Templates** in text props: `"{{item.title}}"`, `"{{state.tasks | countTrue:done}} of {{state.tasks | count}}"`. A string that is exactly one `{{…}}` keeps its type (useful for numbers).
- **Filters**: `count`, `length`, `sum:field`, `countTrue:field`, `countFalse:field`, `upper`, `lower`, `percent` (0–1 → "42%"), `fixed:2`, `default:text`, `date`, `time`, `not`, `json`.
- **Values** in actions can be literals, templates, references `{ "$": "state.draft" }`, or generated values `{ "$fn": "id" }` / `{ "$fn": "now" }`. Objects and arrays may nest these.

## Conditions

Used by `visible`, list `where`, action `when`, `disabled` and `strike`. All keys present must hold.

```jsonc
{ "path": "item.done", "truthy": true }
{ "path": "state.filter", "equals": "open" }          // also notEquals, in: [...]
{ "path": "item.title", "contains": { "$": "state.query" } }  // case-insensitive; empty needle matches
{ "path": "state.draft", "empty": false }             // null, "" and [] are empty
{ "path": "item.score", "gte": 80 }                    // gt, gte, lt, lte
{ "any": [ ... ] }  { "all": [ ... ] }  { "not": { ... } }
```

## Actions

An action prop takes one action or an array (run in order; later actions see earlier changes). Any action may have `"when": <condition>`.

| type | fields | effect |
|---|---|---|
| `set` | `path`, `value` | write a value |
| `toggle` | `path` | flip a boolean |
| `increment` | `path`, `by?` (default 1, may be negative) | add to a number |
| `append` | `path`, `value` | push onto a list |
| `remove` | `path`, `where?` | delete a list item (`"item"`) or an object key; with `where`, remove every item of the list at `path` that matches (test each as `item`) |
| `toast` | `message` (template) | brief message at the bottom |
| `sequence` | `actions` | group actions, usually with `when` |

Writable paths start with `state` or a list item variable (`item.done`, `item` for remove).

## Common props (every node)

`id`, `visible` (condition), `flex`, `alignSelf` (start|center|end|stretch), `margin`, `marginX`, `marginY`, `marginTop|Bottom|Left|Right`, `width`, `height` (number or "50%"), `minHeight`, `maxHeight`, `minWidth`, `maxWidth`, `opacity`. An `id` may be a template (`"book.{{item.id}}"`); the demo driver uses ids to find tap targets.

**Box props** (`stack`, `scroll`, `list`): `direction` (column|row), `gap`, `padding`, `paddingX`, `paddingY`, `paddingTop|Bottom|Left|Right`, `background`, `radius`, `borderWidth`, `borderColor`, `align` (start|center|end|stretch|baseline), `justify` (start|center|end|between|around|evenly), `wrap`, `shadow` (none|soft|lifted).

**Colors**: a theme token (`background`, `surface`, `text`, `muted`, `accent`, `accentText`, `border`, `success`, `warning`, `danger`), a CSS-style color (`#2D4B9E`, `rgba(0,0,0,.4)`), or a template such as `"{{item.color}}"`.

## Nodes

| type | props |
|---|---|
| `stack` | box props, `children`, `action` (makes the whole stack tappable) |
| `scroll` | box props, `children`, `horizontal` |
| `text` | **`value`**, `variant` (display, title, headline, body, callout, caption, label, mono), `color`, `size`, `weight` (regular…heavy), `align`, `lines`, `italic`, `font` (system, serif, mono, rounded, or a family from `theme.fonts`), `strike` (bool or condition), `truncate` (tail, head, middle, clip; needs `lines`), `shrink` (true or a minimum scale 0–1: shrinks to fit, default 1 line) |
| `image` | **`src`** (https URL or template), `aspectRatio` (default 16/9), `radius`, `fit` (cover, contain), `background` |
| `button` | **`label`**, **`action`**, `variant` (primary, secondary, ghost, danger), `size` (sm, md, lg), `icon` (a short string or emoji), `disabled`, `full`, `color` |
| `toggle` | **`bind`**, `label`, `onChange` |
| `checkbox` | **`bind`**, `label`, `strikeWhenChecked`, `color`, `onChange` |
| `input` | **`bind`**, `placeholder`, `label`, `multiline`, `keyboard` (default, number, email), `submit` (action on return), `background` |
| `segmented` | **`bind`**, **`options`** `[{ "label", "value" }]`, `onChange` |
| `chips` | **`bind`**, **`options`**, `onChange` |
| `list` | box props, **`items`** (path to an array), **`template`** (node), `as`, `where` (condition per item), `sortBy` `{ "field", "dir": "asc"\|"desc" }`, `groupBy` (field), `header` (node per group), `groupGap`, `empty` (node), `separator`, `limit` |
| `board` | **`items`**, **`template`**, `as`, `height` (420), `cardWidth` (150), `grid` (snap size), `gridLines`, `background`, `radius`, `onTap`, `onMove`. Items need numeric `x` and `y`; dragging writes them back. Put taps on the board's `onTap`, not on buttons inside cards. |
| `divider` | `color`, `thickness`, `inset` |
| `spacer` | `size` (fixed) or nothing (fills space in a row) |
| `badge` | **`label`**, `tone` (neutral, accent, success, warning, danger), `color`, `background` |
| `progress` | **`value`**, `max` (default 100), `color`, `track`, `thickness` |
| `screens` | **`bind`** (path holding the current screen id), **`screens`** `[{ "id", "node" }]`, `transition` (slide, fade, none). Navigate by `set`ting the bound path; slide direction follows list order. |
| `section` | box props, **`title`**, `caption`, `trailing` (node), `card` (bool), `children` |
| `menu` | **`items`** `[{ "label", "action", "icon"?, "tone"?: "danger", "id"? }]`, `label`, `icon` (default `•••`), `variant`, `size`, `color`. Opens a popover anchored to the trigger. |
| `drawer` | box props, **`open`** (bool path), **`children`**, `side` (left, right). Slides over the screen; tap outside closes it. |
| `sheet` | box props, **`open`**, **`children`**, `title`. Slides up from the bottom. |
| `dialog` | **`open`**, **`title`**, `message`, `children`, `actions` `[{ "label", "action"?, "variant"?, "tone"? }]`, `dismissable`. Each button closes the dialog, then runs its action. |

`drawer`, `sheet` and `dialog` must be direct children of the root node; the app draws them above everything else and hides its own floating controls while one is open. Leave about 80 pt free at the bottom of scrolling content for the **Ask AI** button.

Bold props are required.

## Theme

`scheme` (light, dark), `background`, `surface`, `text`, `muted`, `accent`, `accentText`, `border`, `success`, `warning`, `danger`, `font` (system, serif, mono, rounded, or a `fonts` family), `radius`, `fonts`.

`fonts` loads web fonts at runtime: `{ "Inter": { "400": "https://…/Inter-Regular.ttf", "700": "https://…/Inter-Bold.ttf" }, "Fraunces": "https://…/Fraunces.ttf" }`. https TTF/OTF only, weights 100–900. Text picks the closest loaded weight. The app keeps showing the previous surface until fonts load (at most 4 s).

## Limits

300 KB per file, 1,500 nodes, 32 levels of nesting. Invalid files are rejected as a whole and the app keeps showing the last valid version.

## Not in version 1

Arbitrary code, network requests, device APIs, persistence across app restarts, animations beyond the built-in ones. Add a node or action type to the renderer when a surface genuinely needs one, then document it here.
