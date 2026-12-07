import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { defineForm } from '../define';
import type { DraftStorage, SubmitAction, SubmitResult } from '../types';
import { NguForm } from './ngu-form';

interface Project {
  name: string;
  code: string;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** In-memory draft storage. */
function memoryStorage() {
  const data = new Map<string, unknown>();
  const storage: DraftStorage = {
    load: (key) => data.get(key),
    save: (key, value) => void data.set(key, JSON.parse(JSON.stringify(value))),
    remove: (key) => void data.delete(key),
  };
  return { storage, data };
}

function type(input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** The app's layout: Save sits in a sticky header, outside `<ngu-form>`. */
@Component({
  imports: [NguForm],
  template: `
    <header>
      <button
        type="submit"
        form="project-form"
        class="save"
        [attr.aria-disabled]="form.submitting() || null"
      >
        Save
      </button>
    </header>
    <main>
      <ngu-form
        formId="project-form"
        [form]="form"
        [action]="action"
        (submitted)="sent.push($event)"
        (invalidSubmit)="refused = refused + 1"
      />
    </main>
  `,
})
class OutsideHost {
  static storage: DraftStorage;
  /** The async check on `code`, held open until the test resolves it. */
  static check?: ReturnType<typeof deferred<string | undefined>>;
  sent: Project[] = [];
  refused = 0;
  calls = 0;
  readonly reply = signal(deferred<SubmitResult<Project>>());
  readonly form = defineForm<Project>(
    { name: 'Apollo', code: 'AP' },
    {
      name: { label: 'Name', required: true },
      code: {
        label: 'Code',
        validateAsync: () => (OutsideHost.check ? OutsideHost.check.promise : Promise.resolve(undefined)),
      },
    },
    { draft: { key: 'project', storage: OutsideHost.storage, debounce: 10 } },
  );
  readonly action: SubmitAction<Project> = () => {
    this.calls++;
    return this.reply().promise;
  };
}

describe('NguForm submitted from outside', () => {
  let drafts: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    drafts = memoryStorage();
    OutsideHost.storage = drafts.storage;
    OutsideHost.check = undefined;
  });

  async function setup() {
    const fixture = TestBed.createComponent(OutsideHost);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const save = el.querySelector<HTMLButtonElement>('button.save')!;
    const inputs = el.querySelectorAll<HTMLInputElement>('ngu-form input');
    /** Lets the action's promise chain finish, then renders. */
    const settle = async () => {
      await wait(0);
      await fixture.whenStable();
    };
    return { fixture, host: fixture.componentInstance, el, save, name: inputs[0], code: inputs[1], settle };
  }

  it('gives the inner form the id, and no id without formId', async () => {
    const { el, save } = await setup();
    const form = el.querySelector('ngu-form form')!;
    expect(form.id).toBe('project-form');
    // The browser's own association: this is what a click on the button submits.
    expect(save.form).toBe(form);

    @Component({ imports: [NguForm], template: `<ngu-form [form]="form" submitLabel="Save" />` })
    class Plain {
      readonly form = defineForm({ a: '' }, { a: 'A' });
    }
    const plain = TestBed.createComponent(Plain);
    await plain.whenStable();
    expect((plain.nativeElement as HTMLElement).querySelector('form')!.hasAttribute('id')).toBe(false);
  });

  it('runs the normal submit: action, (submitted), saved state and the draft removed', async () => {
    const { fixture, host, save, name, settle } = await setup();
    type(name, 'Apollo 2');
    await fixture.whenStable();
    await wait(30);
    expect(drafts.data.has('project')).toBe(true);
    expect(host.form.dirty()).toBe(true);

    save.click();
    await fixture.whenStable();
    expect(host.calls).toBe(1);
    host.reply().resolve(undefined);
    await settle();

    expect(JSON.parse(JSON.stringify(host.sent))).toEqual([{ name: 'Apollo 2', code: 'AP' }]);
    expect(host.refused).toBe(0);
    expect(host.form.dirty()).toBe(false);
    expect(host.form.changes()).toEqual({});
    expect(drafts.data.has('project')).toBe(false);
  });

  it('keeps submitting() true from the click, through async checks, to the end of the action', async () => {
    const { fixture, host, save, code, settle } = await setup();
    // Seen by the outside button as a template binding, at every change detection.
    const seen: boolean[] = [];
    const record = () => {
      fixture.detectChanges();
      seen.push(save.getAttribute('aria-disabled') === 'true');
    };
    expect(host.form.submitting()).toBe(false);
    expect(save.hasAttribute('aria-disabled')).toBe(false);

    // A new code starts a server check that is still running when Save is clicked.
    const check = (OutsideHost.check = deferred<string | undefined>());
    type(code, 'AP2');
    fixture.detectChanges();
    expect(host.form.tree.code().pending()).toBe(true);

    save.click();
    record();
    // Waiting for the async check on `code`: the action has not started yet.
    expect(host.form.submitting()).toBe(true);
    expect(host.calls).toBe(0);

    check.resolve(undefined);
    await settle();
    record();
    // The action is running and its reply is still on the way.
    expect(host.calls).toBe(1);
    expect(host.form.submitting()).toBe(true);

    // A second click while busy is ignored: aria-disabled does not stop the browser's submit.
    save.click();
    await wait(0);
    record();
    expect(host.calls).toBe(1);

    host.reply().resolve(undefined);
    await settle();
    record();
    expect(host.form.submitting()).toBe(false);
    expect(save.hasAttribute('aria-disabled')).toBe(false);
    expect(seen).toEqual([true, true, true, false]);
    expect(host.sent.length).toBe(1);
  });

  it('stays submitting while the action reports errors, then shows them and stops', async () => {
    const { fixture, host, el, save, settle } = await setup();
    save.click();
    await fixture.whenStable();
    expect(host.form.submitting()).toBe(true);
    host.reply().resolve({ code: 'Code already used' });
    await settle();
    expect(host.form.submitting()).toBe(false);
    expect(host.refused).toBe(1);
    expect(host.sent).toEqual([]);
    expect(el.querySelector('.ngu-error')?.textContent?.trim()).toBe('Code already used');
  });

  it('refuses an invalid form and focuses the first problem', async () => {
    const { fixture, host, save, name, settle } = await setup();
    type(name, '');
    await fixture.whenStable();
    save.click();
    await settle();
    expect(host.calls).toBe(0);
    expect(host.refused).toBe(1);
    expect(host.form.submitting()).toBe(false);
    expect(document.activeElement).toBe(name);
  });
});

describe('NguForm [nguActions]', () => {
  @Component({
    imports: [NguForm],
    template: `
      <ngu-form [form]="form" submitLabel="Save" (submitted)="sent = sent + 1">
        <button nguActions type="button" class="cancel" (click)="cancelled = cancelled + 1">Cancel</button>
      </ngu-form>
    `,
  })
  class ActionsHost {
    sent = 0;
    cancelled = 0;
    readonly form = defineForm({ name: 'Ana' }, { name: 'Name' });
  }

  it('puts the projected buttons in the actions row, after Save', async () => {
    const fixture = TestBed.createComponent(ActionsHost);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const row = el.querySelector('.ngu-actions')!;
    expect(Array.from(row.children).map((b) => b.textContent?.trim())).toEqual(['Save', 'Cancel']);

    row.querySelector<HTMLButtonElement>('.cancel')!.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.cancelled).toBe(1);
    expect(fixture.componentInstance.sent).toBe(0);
  });

  @Component({
    imports: [NguForm],
    template: `
      <ngu-form [form]="form" submitLabel="Create">
        <button nguActions type="button" class="cancel">Cancel</button>
      </ngu-form>
    `,
  })
  class StepsHost {
    readonly form = defineForm(
      { one: { a: 'x' }, two: { b: 'y' } },
      { one: { title: 'One', fields: { a: 'A' } }, two: { title: 'Two', fields: { b: 'B' } } },
      { layout: 'steps' },
    );
  }

  it('keeps them in a wizard row between Back and Next as steps change', async () => {
    const fixture = TestBed.createComponent(StepsHost);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const labels = () => Array.from(el.querySelector('.ngu-actions')!.children).map((b) => b.textContent?.trim());
    expect(labels()).toEqual(['Cancel', 'Next']);

    el.querySelector<HTMLButtonElement>('.ngu-next')!.click();
    await fixture.whenStable();
    await wait(0);
    await fixture.whenStable();
    expect(labels()).toEqual(['Back', 'Cancel', 'Create']);
  });
});
