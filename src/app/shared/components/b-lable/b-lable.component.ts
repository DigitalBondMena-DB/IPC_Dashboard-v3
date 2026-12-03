import { Component, input } from '@angular/core';

@Component({
  selector: 'app-b-lable',
  imports: [],
  templateUrl: './b-lable.component.html',
  styleUrl: './b-lable.component.css',
})
export class BLableComponent {
  readonly id = input<string>('');
  readonly label = input<string>('');
  readonly subLable = input<string>('');
}
