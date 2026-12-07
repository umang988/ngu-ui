import { Component, signal } from '@angular/core';
import { defineForm, NguForm, type SubmitAction } from 'ngu-form';

interface Project {
  name: string;
  code: string;
}

@Component({
  selector: 'demo-outside',
  imports: [NguForm],
  template: `
    <!-- In the app this is a sticky page header, outside the form. -->
    <div class="demo-toolbar">
      <span class="demo-status" role="status">{{ form.submitting() ? 'Saving…' : saved() }}</span>
      <button type="submit" form="project-form" [attr.aria-disabled]="form.submitting() || null">Save</button>
    </div>
    <ngu-form formId="project-form" [form]="form" [action]="save" (submitted)="saved.set('Saved')" />
  `,
})
export class OutsideDemo {
  readonly saved = signal('');
  readonly form = defineForm<Project>(
    { name: 'Apollo', code: '' },
    { name: { label: 'Name', required: true }, code: { label: 'Code', required: true, maxLength: 6 } },
  );

  readonly save: SubmitAction<Project> = async () => {
    await new Promise((done) => setTimeout(done, 1200));
    return undefined;
  };
}
