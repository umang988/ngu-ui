# Submitting from outside `<ngu-form>`

Since ngu-form 0.7.1. Live demos: [Submitting](https://ngu-form.netlify.app/submitting#outside).

## A Save button outside the form

Give `<ngu-form>` a `formId`. It becomes the `id` of the `<form>` it renders, so any
`<button type="submit" form="…">` on the page submits it, wherever the button sits: a sticky
page header, a toolbar or a dialog footer.

```html
<header class="page-header">
  <h1>Project</h1>
  <button type="submit" form="project-form" [attr.aria-disabled]="project.submitting() || null">
    Save
  </button>
</header>

<ngu-form formId="project-form" [form]="project" [action]="save" (submitted)="saved($event)" />
```

The outside button goes through the same submit as the built-in one:

1. Every field is marked touched, and the submit waits for pending `validateAsync` checks.
2. An invalid form is refused: `(invalidSubmit)` fires, focus moves to the first problem and
   the error summary opens when `errorSummary` is on.
3. A valid form runs `[action]`. Errors it returns show on their fields; nothing returned means
   saved: `(submitted)` emits the payload, the form becomes pristine, `changes()` starts again
   from the saved value, and the stored draft is removed.

Leave `submitLabel` unset when the outside button is the only one; with it set, both buttons
work. In a wizard (`layout: 'steps'`) the outside button acts like Enter in a field: Next until
the last step, then submit.

The `id` is the page's: keep it unique, the same as any other element id.

## The busy state

`form.submitting()` (on the `FormDef` from `defineForm`) is `true` from the click, through
pending async checks, to the end of the action, including the `(submitted)` handler. It turns
`false` when the action is done, has returned errors, or has thrown, and right away when the
form is refused as invalid.

Bind the outside button to it with `aria-disabled`, not `disabled`: a disabled button loses
keyboard focus, which then falls to the page. `aria-disabled` does not stop the browser from
submitting, but `<ngu-form>` ignores a submit while one is running, so a double click runs the
action once.

`<ngu-form>` also ignores a submit while `load` is still loading, after `load` failed, and while
the form is `disabled` or `readonly`. To show that on the outside button too:

```html
[attr.aria-disabled]="project.submitting() || project.loading() || null"
```

## A Cancel button next to submit

Content marked `nguActions` goes into the actions row: after the submit button, or between
Back and Next in a wizard.

```html
<ngu-form [form]="project" submitLabel="Save">
  <button nguActions type="button" class="btn-secondary" (click)="cancel()">Cancel</button>
</ngu-form>
```

- The row is there only when the form has `submitLabel` or steps. Without them, `nguActions`
  content is not shown: put your buttons in `<ngu-form>` without the attribute (they then go
  after the fields) or outside it.
- Give a Cancel button `type="button"`. A plain `<button>` inside a form is a submit button.
- ngu-form styles only its own buttons, so style yours. The row is a flex row with a `0.75rem`
  gap; `--ngu-actions-justify` aligns it, and the class map's `actions` slot adds classes to it.
  To put Cancel before Save, give it `style="order: -1"`.
