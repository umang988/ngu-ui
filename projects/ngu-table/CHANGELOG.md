# Changelog

## 0.2.0 (2026-12-04): Themed rows-per-page picker, CSS zoom

### Changed

- **The rows-per-page picker is an `<ngu-dropdown>`**, not a native `<select>`. The operating
  system drew the select's open list, which ignored the `--ngu-*` theme and dark mode. The
  picker keeps its name ("Rows per page"), its labels (`messages.pageSize`) and its behavior:
  the same `pageSize`, `(pageSizeChange)` and query, and a new size still goes back to page 0.
  It works from the keyboard (arrow keys, Enter, Escape) and has no clear button or search box.
- **New peer dependency: `ngu-dropdown` 0.1.3 or newer**, which needs `@angular/forms`. npm 7
  and later install it with the table.

### Fixed

- Under CSS `zoom` (such as `html { zoom: 0.9 }`) the filter panel landed short of its
  button, more so the further the button was from the top-left corner, and a virtual list
  measured its rows too short. Both now convert viewport pixels into the page's CSS pixels.

### Migration

- Install ngu-dropdown next to the table if your package manager does not add peer
  dependencies: `npm install ngu-dropdown`.
- `.ngu-tbl-page-size` is now the class of the `<ngu-dropdown>` host. It places the picker in
  the footer and passes it the table's colors; the field, `.ngu-tbl-page-size .ngu-dd-trigger`,
  draws its own border, radius and padding. It looks as the select did: the footer's text size,
  the pager buttons' height (`2rem`), and as wide as its longest choice, so it no longer
  changes width between sizes. Rules written for the select (`border`, `padding`, `height`,
  `background`, `font`) no longer reach the control. Colors follow the `--ngu-*` variables you
  already set on the table. For the rest, move the rules to the field with a class of your own
  in front, for example `.orders .ngu-tbl-page-size .ngu-dd-trigger`: the table sets the
  field's size with `.ngu-tbl-footer .ngu-tbl-page-size .ngu-dd-trigger`.

## 0.1.0 (2026-10-19): First release

### Added

- `<ngu-table>` with three sources of rows: `[fetchFn]` (the table owns the query and asks the
  server again when page, size, search, sort or applied filters change), `[rows]` with
  `mode="client"` (searched, sorted and paged in the browser), and `[rows]` alone (your
  component pages through `[(page)]`, `[(pageSize)]`, `[(sort)]` and `(searchChange)`).
- `fetchFn` may return an Observable or a Promise and receives an `AbortSignal`. A new query
  cancels the request in flight; `reload()` runs the current one again; a failed request shows
  a notice with Try again and emits `(loadError)`. On the server, rendering waits for the
  first page.
- Column types `text`, `number`, `currency`, `percent`, `date`, `datetime`, `badge`,
  `boolean`, `avatar`, `image`, `email`, `phone`, `link` and `progress`, with dot paths,
  `formatter`, `hidden`, `width`, `wrap`, `sortField` and `exportField`. Cells are formatted
  once per row object.
- Templates: `nguTableCell` for a column, `nguTableRowActions` for extra row buttons,
  `nguTableEmpty` for the empty notice, and a `[nguTableEmptyIcon]` slot for its icon alone.
- Toolbar: a debounced search box with `searchMinLength`, a Clear button that resets search,
  sort and filters in one request, a filter panel of your `[nguTableFilters]` content applied
  with one button, `[nguTableTabs]` and `commitFilters()` for controls that apply at once,
  `[nguTableToolbar]` for your own controls, and Add, Import and CSV Export buttons.
- Row actions: View, Edit and Delete with `canEdit` and `canDelete` rules, a native modal
  confirmation dialog, clickable rows that also open with Enter, and `link` columns.
- A pager with a window of page numbers, a rows-per-page picker, and a page clamped to the
  last one once the total is known.
- Virtual scrolling with `pagination="virtual"`: only the rows in view are drawn, inside
  `maxHeight` (default `32rem`). Rows in hand are searched and sorted as a whole; with
  `fetchFn` the scrollbar is sized to the server's total and only the pages under the scroll
  position are asked for, kept in a bounded buffer, with placeholders until they arrive. The
  row height is measured (or set with `rowHeight`), columns are sized for the longest values
  in a sample of the list, and
  `aria-rowcount` / `aria-rowindex` give screen readers the whole count.
- `provideNguTableConfig`, also in its own entry point `ngu-table/config` so an app config can
  import it without the table: messages (a signal switches language live), page size and choices,
  row key, search debounce and minimum length, empty text, date formats, currency code,
  `currencyLocale` for per-currency grouping, `badgeTones`, and a `searchMemory` hook that keeps
  each table's search between screens.
- Styles that read the shared `--ngu-*` variables, with light and dark defaults from the page's
  `color-scheme`, right-to-left support, reduced motion and forced colors.
