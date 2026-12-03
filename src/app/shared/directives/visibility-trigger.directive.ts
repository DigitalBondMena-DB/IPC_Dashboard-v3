import { Directive, ElementRef, inject, OnDestroy, OnInit, output } from '@angular/core';

@Directive({
  selector: '[appVisibilityTrigger]',
  standalone: true
})
export class VisibilityTriggerDirective implements OnInit, OnDestroy {
  readonly visible = output<void>();

  private element = inject(ElementRef);
  private observer: IntersectionObserver | null = null;

  ngOnInit(): void {
    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          this.visible.emit();
        }
      },
      {
        root: null, // relative to document viewport
        threshold: 0.1, 
        rootMargin: '100px' // Trigger when target is 100px before appearing
      }
    );

    this.observer.observe(this.element.nativeElement);
  }

  ngOnDestroy(): void {
    if (this.observer) {
      this.observer.disconnect();
    }
  }
}
