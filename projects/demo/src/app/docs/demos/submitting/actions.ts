import { Component } from '@angular/core';
import { defineForm, NguForm } from 'ngu-form';

@Component({
  selector: 'demo-actions',
  imports: [NguForm],
  template: `
    <ngu-form [form]="form" submitLabel="Save">
      <button nguActions type="button" class="demo-secondary" (click)="form.reset()">Cancel</button>
    </ngu-form>
  `,
})
export class ActionsDemo {
  readonly form = defineForm({ title: 'Quarterly report' }, { title: { label: 'Title', required: true } });
}
