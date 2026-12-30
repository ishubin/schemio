---
name: schemio-templates
description: Read, understand, and create Schemio YAML/JSON item templates that use $-prefixed directives and SchemioScript
license: Mozilla Public License Version 2.0
metadata:
  author: Ivan Shubin
  version: 1.0.0
---

# Schemio Templates Skill

## Overview

Schemio templates are YAML (or JSON) files that define reusable diagram item templates. They combine **declarative structure** (the shape of the output item tree) with **SchemioScript** (embedded logic that computes values, iterates collections, and builds dynamic content).

**This skill complements the `schemioscript` skill.** While `schemioscript` documents the scripting language itself, this skill documents the **templating layer** — the `$-`prefixed directives that control how a YAML/JSON template is processed into a concrete item tree.

**Key Characteristics:**
- Templates are YAML files processed into JSON at build time
- Special field prefixes (`$`, `$-`) drive template logic
- SchemioScript (`.sch` files) is imported and executed before template rendering
- The templating engine compiles templates into functions: `(data) => itemTree`

---

## Build Pipeline

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────────┐
│  template.yaml  │────▶│ build-template-  │────▶│   template.json     │
│  + imports .sch │     │    index.py      │     │  (init = .sch concat)│
└─────────────────┘     └──────────────────┘     └─────────────────────┘
                                                            │
                                                            ▼
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────────┐
│   Item tree     │◀────│ compileJSON-     │◀────│  ItemTemplate.js    │
│   (rendered)    │     │   Template()     │     │  compileItemTemplate│
└─────────────────┘     └──────────────────┘     └─────────────────────┘
```

### Step 1: YAML → JSON (`build-template-index.py`)

The Python build script:
1. Parses the YAML file
2. Resolves the `import:` list — reads each `.sch` file and **concatenates them into the `init` field**
3. Writes the result as a `.json` file alongside the `.yaml`

```yaml
# In mind-map.yaml:
import:
    - ./src/item.sch
    - ./src/control.sch
    - ./src/mind-map.sch

# After processing, template.init contains the full concatenated SchemioScript source
```

### Step 2: JSON → Compiled Builders (`ItemTemplate.js`)

`compileItemTemplate()` creates four compiled builders from the template:

| Builder | Wraps | `$-eval` init? | Purpose |
|---------|-------|----------------|---------|
| `compiledControlBuilder` | `controls` | Yes | Renders template controls |
| `itemBuilder` | `item` | Yes | Build phase — initial item tree |
| `itemPostBuilder` | `item` | **No** | Post-build phase — re-render without re-running init |
| `editorJSONBuilder` | `editor` | Yes | Editor panels |

Each builder is created via `compileJSONTemplate({...
customDefinitions, '$-eval': initBlock, item: template.item})`. The `$-eval` directive ensures the imported SchemioScript runs **before** the template fields are processed, populating the scope with computed variables.

### Step 3: Rendering (`templater.js`)

`compileJSONTemplate(obj)` returns a function `(data) => result`. When invoked:
1. A root `Scope` is created from `data` (template args, `width`, `height`, `templateAssets`, `context`, template functions)
2. `$-eval` script runs (the imported `.sch` code), mutating the scope
3. Template fields are processed recursively, evaluating `$-` directives

---

## Template Directives Reference

### String-Level Directives (field values starting with `$`)

These apply to **string values** in the template:

| Syntax | Meaning | Example from pie-chart.yaml |
|--------|---------|------------------------------|
| `$varName` | Variable reference (shorthand expression) | `fill: $background` |
| `$obj.field` | Property access (shorthand) | `name: $slice.name` |
| `${expression}` | Full SchemioScript expression | `x: ${entry.x + 5}` |
| `` $`text ${expr}` `` | String template with interpolation | `id: $`slice-${slice.id}`` |
| `$$` | Escaped dollar (literal `$`) | `$$not-a-var` renders as `$not-a-var` |

**Important:** The shorthand `$varName` and `$obj.field` only support simple variable references and dot-notation property access. For anything more complex (arithmetic, function calls, conditionals), use `${...}`.

**Preferred style:** For field values, always prefer the string-level shorthands above over the object-level `{$-expr: "..."}` form. Both compile to the same SchemioScript expression, but the shorthand is more concise and is the dominant style in existing templates (pie-chart.yaml, tooltip.yaml, component.yaml). Use `$var` / `$obj.field` for simple references and `${expr}` for complex expressions. Reserve `{$-expr: ...}` for cases where the directive must appear as an object key, e.g. inside `$-recurse` options (`object: {$-expr: "rootItem"}`) or `$-extend`.

### Object-Level Directives (keys starting with `$-`)

These apply as **keys within an object**:

| Directive | Purpose | Example |
|-----------|---------|---------|
| `$-expr: "expr"` | Evaluate SchemioScript expression, use result as value. **Prefer `$var` / `${expr}` string shorthand for plain field values** (see above) | `shapeProps: {$-expr: "toJSON(it.shapeProps)"}` |
| `$-str: "text"` | String template (supports `${}` interpolation); array joined with `\n` | `$-str: "Hello ${name}"` |
| `$-rawstr: "text"` | Raw string, no processing; array joined with `\n` | `$-rawstr: ["line1", "line2"]` |
| `$-eval: "script"` | Execute SchemioScript for side effects before processing sibling fields | `$-eval: initBlock` (used internally) |
| `$-extend: {obj}` | Merge fields from another object/expression into current object | `$-extend: {$-expr: "toJSON(control)"}` |
| `$-ref: "name"` | Reference a `$-def:` definition | `$-ref: "myFragment"` |
| `$-def:name` | Define a reusable named fragment (not rendered) | `$-def:header: {type: "rect"}` |
| `$-recurse: {...}` | Recursive tree builder (see below) | See mind-map.yaml `item:` section |

**All `$-`prefixed keys are excluded from the output.** They are directives, not data.

### Array-Level Directives (items within arrays)

These apply to **objects inside arrays** (e.g., `childItems: [...]`):

| Directive | Purpose | Example from pie-chart.yaml |
|-----------|---------|------------------------------|
| `$-foreach: {source, it, index?}` | Iterate a List/array, emit one output item per element | `$-foreach: {source: "slices", it: "slice"}` |
| `$-for: {start, until, step?, it}` | C-style loop, emit one output item per iteration | `$-for: {start: 0, until: 10, it: "i"}` |
| `$-if: "cond"` | Conditional item; followed by optional `$-else-if` / `$-else` siblings | `$-if: "hasLabels"` |
| `$-else-if: "cond"` | Additional condition after `$-if` | (must immediately follow `$-if` or another `$-else-if`) |
| `$-else` | Fallback after `$-if`/`$-else-if` chain | (must immediately follow the chain) |
| `$-recurse: {...}` | Recursive tree builder as array item | See mind-map.yaml |

**Combining `$-if` with loops:** An object can have both `$-foreach` (or `$-for`) and `$-if`. The `$-if` acts as a **filter** — only iterations where the condition is true produce output.

```yaml
# Filter pattern: only emit items where condition holds
- $-foreach: {source: "items", it: "item"}
  $-if: "item.visible"
  id: $item.id
```

---

## The `$-recurse` Directive (Deep Dive)

`$-recurse` is the most powerful directive — it recursively walks a tree structure and transforms each node.

```yaml
item:
  $-recurse:
    object: {$-expr: "rootItem"}   # Root source object (SchemioScript expression)
    it: 'it'                        # Iterator variable name for current node
    children: 'it.childItems'       # Expression to fetch children of current node
    dstChildren: 'childItems'       # Field name in output where processed children go
  id: {$-expr: "it.id"}             # Fields below define the output shape for each node
  name: {$-expr: "it.name"}
  # ... more fields ...
```

**How it works:**
1. `object` is evaluated to get the root source node
2. For each node, `it` is bound to that node in a child scope
3. The sibling fields (excluding `$-recurse`) are processed to build the output object
4. `children` is evaluated to get child source nodes
5. Each child is recursively processed via `buildObject`
6. Processed children are appended to the `dstChildren` field of the output object

**Used in mind-map.yaml** to convert a SchemioScript `Item` struct tree (built by `buildTemplateItems()`) into a plain JSON item tree.

---

## Scope Model

Understanding scope is critical to reading templates.

### Scope Hierarchy

```
Root Scope (data passed to compiled template)
├── Template args (from `args:` section, e.g. `background`, `data`, `padding`)
├── width, height (item dimensions)
├── templateAssets (Map of asset ID → URL)
├── context {phase, eventName, eventId}
├── Template functions (createTemplateFunctions)
│
├── [$-eval runs here — imported .sch script mutates this scope]
│   ├── Variables defined by .sch script (slices, legend, rootItem, controls, etc.)
│   └── Functions defined by .sch script (buildLegend, encodeMindMap, etc.)
│
├── Child Scope (per object field — scope.newScope())
│   └── Loop iterators (slice, entry, label, control, it)
│       └── Grandchild Scope (nested fields)
```

### Key Scope Behaviors

- **`get(varName)`** walks up the parent chain until found; throws if not defined
- **`set(varName, value)`** finds the scope that already has the variable and sets it there; if none has it, sets on current scope
- **`newScope()`** creates a child scope with empty data and parent pointer
- **Each object field is built in its own `newScope()`** — this isolates field-level computations
- **Loop iterators** (`it` in `$-foreach`) are set on a shared child scope for all iterations

### SchemioScript Types in Scope

The scope can contain SchemioScript types that need conversion:

| SchemioScript Type | JSON Equivalent | Conversion |
|--------------------|-----------------|------------|
| `List` | Array | `toJSON(list)` or automatic in some contexts |
| `Map` | Object | `toJSON(map)` |
| `Vector` | `{x, y}` | `toJSON(vector)` |
| Struct instance | Object | `toJSON(struct)` or manual field access |

**Common pattern:** Use `{$-expr: "toJSON(variable)"}` to convert a SchemioScript value to plain JSON for output.

---

## Anatomy of a Template File

```yaml
# === Metadata ===
name: Template Name
description: "Description text"
preview: "/path/to/preview.svg"
defaultArea: {x: 0, y: 0, w: 200, h: 60}

# === Arguments (become scope variables) ===
args:
    myArg: {type: "string", value: "default", name: "My Arg"}
    data: {type: "array", value: [...], args: {...}}  # Array args have sub-args

# === Imports (SchemioScript files, concatenated into init) ===
import:
    - ./src/helpers.sch
    - ./src/logic.sch

# === Event Handlers (SchemioScript expressions) ===
handlers:
    delete: onDeleteItem(itemId, item)
    area: onAreaUpdate(itemId, item, area)

# === Controls (rendered as template controls) ===
controls:
    - $-foreach: {source: "controls", it: "control"}
      $-extend: {$-expr: "toJSON(control)"}

# === Assets (key → path mapping, available as templateAssets Map) ===
assets:
    "icon-name": "art/icons/icon.svg"

# === Editor Panels ===
editor:
    panels:
        - id: my-panel
          condition: 'shouldPanelBeDisplayed(selectedItemIds)'
          type: item-menu
          click: 'onPanelClick(selectedItemIds, panelItem)'
          items:
              - $-foreach: {source: "getItems()", it: "it"}
                $-extend: {$-expr: "toJSON(it)"}

# === Item Template (the actual output structure) ===
item:
    id: root
    name: My Template
    shape: rect
    shapeProps:
        fill: $background          # Shorthand variable reference
        strokeColor: ${strokeColor} # Full expression
    childItems:
        - $-foreach: {source: "items", it: "item"}
          id: $`item-${item.id}`   # String template
          name: $item.name
```

---

## Real-World Patterns

### Pattern 1: Compute-then-Render (pie-chart.yaml)

The `.sch` import computes derived data; the YAML template renders it.

**`src/pie-chart.sch`** (executed via `$-eval`):
```js
local slices = dataToSlices(data)       // Converts arg `data` to PieSlice structs
alignSlices(slices, initialAngle, true) // Computes percentages and angles
local legend = if (hasLegend) { buildLegend(data) } else { Legend() }
local sliceLabels = if (hasLabels) { buildSliceLabels(...) } else { List() }
```

**`pie-chart.yaml`** (renders the computed data):
```yaml
item:
  childItems:
  - $-foreach: {source: "slices", it: "slice"}   # `slices` from .sch scope
    id: $`slice-${slice.id}`
    shape: pie_segment
    area:
      r: $slice.angle                             # Property access shorthand
    shapeProps:
      percent: $slice.percent
      fill: {type: solid, color: $slice.color}
```

**Key insight:** The `.sch` script runs first (via `$-eval`), populating the scope with `slices`, `legend`, `sliceLabels`, `chartWidth`, `chartHeight`. The YAML then references these as if they were template arguments.

### Pattern 2: Struct Tree → JSON Tree (mind-map.yaml)

The `.sch` import builds a tree of `Item` struct instances; `$-recurse` converts it to JSON.

**`src/mind-map.sch`** (executed via `$-eval`):
```js
if (context.phase == 'build') {
    rootItem = buildTemplateItems(rootNode)  // Returns Item struct tree
    rootItem.name = 'Mind map'
}
```

**`mind-map.yaml`** (converts struct tree to JSON):
```yaml
item:
  $-recurse: {object: {"$-expr": "rootItem"}, it: 'it', children: 'it.childItems', dstChildren: 'childItems'}
  id: {$-expr: "it.id"}
  name: {$-expr: "`${it.name}`"}
  shape: {$-expr: "it.shape"}
  shapeProps: {$-expr: "toJSON(it.shapeProps)"}
  args: {$-expr: "it.getArgs()"}
  area:
    x: {$-expr: "it.x"}
    y: {$-expr: "it.y"}
    w: {$-expr: "it.w"}
    h: {$-expr: "it.h"}
```

**Key insight:** `$-recurse` walks the `Item` struct tree. At each node, `it` refers to the current `Item` struct. Fields use `$-expr` to extract and convert struct properties. `toJSON()` converts SchemioScript `Map`/`List` to plain JSON.

### Pattern 3: Dynamic Editor Panels (mind-map.yaml)

Editor panels use `$-foreach` to generate items from SchemioScript functions.

```yaml
editor:
  panels:
  - id: node-icon-selector
    condition: 'shouldNodeIconSelectorBeDisplayed(selectedItemIds)'
    type: item-menu
    click: 'selectIconForItems(selectedItemIds, panelItem)'
    items:
    - $-foreach: {source: "getAllAvailableIcons()", it: 'icon'}
      id: {$-expr: icon.id}
      name: {$-expr: icon.id}
      shape: 'image'
      shapeProps:
        image: {$-expr: "icon.url"}
```

**Key insight:** `condition` and `click` are **string expressions** evaluated by `compileTemplateCall` and `compileTemplateExpressions` respectively — not template directives. They run in a scope that includes the init block (imported `.sch`) plus `selectedItemIds` and template functions.

### Pattern 4: Controls with `$-extend` (mind-map.yaml)

```yaml
controls:
- $-foreach: {source: "controls", it: "control"}
  $-extend: {$-expr: "toJSON(control)"}
```

**Key insight:** `$-extend` merges all fields from the evaluated expression into the current object. Here, each `Control` struct is converted to JSON and its fields become the control definition. This is a compact way to render a list of struct instances without manually mapping each field.

### Pattern 5: Nested Loops (pie-chart.yaml)

```yaml
- id: legend-container
  childItems:
  - $-foreach: {source: legend.entries, it: entry}
    id: $`legend-entry-icon-${entry.id}`
    area:
      x: ${entry.x + 5}
      y: ${ entry.y + entry.h / 2 - iconSize/2 }
  - $-foreach: {source: legend.entries, it: entry}
    id: $`legend-entry-label-${entry.id}`
    # ... label config ...
```

**Key insight:** Two separate `$-foreach` loops over the same source generate different item types (icons and labels). The `legend` variable comes from the `.sch` script; `iconSize` is a template arg. Both are accessible in the same scope.

---

## Reading Guide: How to Analyze an Unfamiliar Template

When encountering a Schemio template you don't recognize, follow these steps:

### 1. Identify the imports

Look at the `import:` section. These `.sch` files contain the logic that runs before rendering. Read them to understand:
- What variables they define (these become available in the template scope)
- What functions they define (used by handlers, conditions, clicks)
- What structs they define (used to build data structures)

### 2. Trace the data flow

```
Template args (args:) ──┐
                        ├──▶ .sch script (init) ──▶ computed variables ──┐
width, height ──────────┤                                                │
context.phase ──────────┘                                                │
                                                                         ▼
                                                                   YAML template
                                                                   ( $- directives )
                                                                         │
                                                                         ▼
                                                                   Item tree
```

### 3. Map directives to output

For each `$-` directive, ask:
- **Where does the source data come from?** (template arg, `.sch` variable, loop iterator)
- **What does it produce?** (single value, array of items, merged object)
- **What scope does it run in?** (root, child, loop iteration)

### 4. Watch for these common confusions

| Confusion | Resolution |
|-----------|------------|
| `$var` vs `${...}` vs `$-expr` | All three evaluate SchemioScript. Prefer `$var` / `$obj.field` for simple references and `${...}` for complex expressions; `{$-expr: "..."}` is the equivalent but verbose object form — avoid it for plain field values |
| `$-if` on object vs array | On array items: conditional emission. On loop items: filter condition. |
| Where does `it`/`slice`/`entry` come from? | Loop iterator from enclosing `$-foreach` or `$-recurse` |
| Why is a field missing from output? | It starts with `$-` (directive, not data) or `$-def:` (definition) |
| `context.phase` values | `'build'` (initial), `'post-build'` (re-render), `'event'` (handler/editor) |

---

## Directives Quick Reference Card

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    SCHEMIO TEMPLATE QUICK REFERENCE                         │
├─────────────────────────────────────────────────────────────────────────────┤
│ STRING VALUES (field values) — PREFERRED:                                   │
│   $var          variable reference                                          │
│   $obj.field    property access                                             │
│   ${expr}       full SchemioScript expression                               │
│   $`text ${e}`  string template                                             │
│   $$            escaped dollar                                              │
├─────────────────────────────────────────────────────────────────────────────┤
│ OBJECT KEYS (directives):                                                   │
│   $-expr: "e"     evaluate expression, use as value                         │
│   $-str: "text"   string template (${} interpolation)                       │
│   $-rawstr: ""    raw string (no processing)                                │
│   $-eval: "s"     execute script for side effects (before other fields)     │
│   $-extend: {o}   merge object fields into current                          │
│   $-ref: "name"   reference $-def: definition                               │
│   $-def:name      define reusable fragment (not rendered)                   │
├─────────────────────────────────────────────────────────────────────────────┤
│ ARRAY ITEMS (loop/conditional):                                             │
│   $-foreach: {source: "expr", it: "name", index?: "idx"}                    │
│   $-for: {start: n, until: n, step?: n, it: "name"}                         │
│   $-if: "cond"     conditional item (followed by $-else-if / $-else)        │
│   $-recurse: {object, it, children, dstChildren}                            │
├─────────────────────────────────────────────────────────────────────────────┤
│ KEY BEHAVIORS:                                                              │
│   • All $-prefixed keys are excluded from output                            │
│   • Prefer $var / ${expr} shorthand over {$-expr: "..."} for field values   │
│   • $-eval runs before sibling fields in same object                        │
│   • Each field builds in scope.newScope() (child scope)                     │
│   • $-if on a loop item acts as a filter                                    │
│   • Arrays are flatMapped — each builder returns an array                   │
│   • toJSON() converts List/Map/Vector/struct to plain JSON                  │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## Implementation Reference

### Key Files

| File | Role |
|------|------|
| `src/ui/templater/templater.js` | Core templating engine — `compileJSONTemplate()`, all `$-` directive handling |
| `src/ui/templater/scope.js` | Scope class — variable resolution, parent chain |
| `src/ui/templater/strings.js` | String template parsing (`${}` interpolation) |
| `src/ui/templater/ast.js` | SchemioScript expression parser — `parseExpression()` |
| `src/ui/templater/json.js` | `convertScriptObjectToJSON()` — List/Map/Vector → JSON |
| `src/ui/components/editor/items/ItemTemplate.js` | Template compilation orchestration — `compileItemTemplate()` |
| `build-template-index.py` | Build script — YAML → JSON, resolves `import:` into `init` |

### Entry Points

```js
// Compile a template object into a render function
import { compileJSONTemplate } from './templater/templater';
const render = compileJSONTemplate(templateObj);
const result = render(data);  // data becomes root scope

// Process a template once (compile + render)
import { processJSONTemplate } from './templater/templater';
const result = processJSONTemplate(templateObj, data);

// Compile a standalone SchemioScript expression (for conditions, clicks)
import { compileTemplateCall, compileTemplateExpressions } from './templater/templater';
const conditionFn = compileTemplateCall('shouldShow(selectedItemIds)', data);
const clickFn = compileTemplateExpressions('onClick(selectedItemIds, panelItem)', data);
```

---

## Limitations and Gotchas

1. **`$var` shorthand is limited** — only simple variable names and dot-notation property access. Use `${...}` for anything complex (still preferred over `{$-expr: ...}`).)

2. **`$-else` / `$-else-if` must immediately follow `$-if`** in the array. They are consumed as part of the `$-if` chain during compilation. Placing them elsewhere causes a compile error.

3. **`$-recurse` requires all four fields**: `object`, `it`, `children`, `dstChildren`. Missing any throws a compile error.

4. **`$-foreach` requires `source` and `it`**. Missing either throws a compile error.

5. **`$-for` requires `until` and `it`**. `start` defaults to 0, `step` defaults to 1.

6. **Scope variable lookup throws if not found** — there is no `undefined` fallback. Make sure all referenced variables are defined in args, imports, or enclosing scopes.

7. **SchemioScript types need explicit conversion** — `List`, `Map`, `Vector`, and struct instances are not automatically converted to JSON in all contexts. Use `toJSON()` via `$-expr` when needed.

8. **`context.phase` gates build logic** — `.sch` scripts often check `context.phase == 'build'` to only run expensive computations during initial build, not on post-build re-renders or events.

9. **String templates use `${}` not `{{}}`** — interpolation syntax is `${expression}`, same as JS template literals but parsed by Schemio's own string template parser.

10. **Arrays in templates are flatMapped** — each array item builder returns an array (even if empty or single-item), and all results are flattened. This is why `$-if` with no matching condition produces zero output items (not `null`).
