import { Component, input } from '@angular/core';

@Component({
  standalone: true,
  templateUrl: './placeholder.component.html',
  styleUrl: './placeholder.component.scss'
})
export class PlaceholderComponent {
  readonly title = input('Workspace');
}
