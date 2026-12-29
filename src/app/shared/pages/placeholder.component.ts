import { Component, input } from '@angular/core';

@Component({
  standalone: true,
  templateUrl: './placeholder.component.html'
})
export class PlaceholderComponent {
  readonly title = input('Workspace');
}
