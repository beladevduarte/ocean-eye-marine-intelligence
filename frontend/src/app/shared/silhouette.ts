import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SpeciesGroup } from '../core/models';

/** Silhuetas desenhadas à mão (viewBox 120×60), uma por grupo. */
const PATHS: Record<SpeciesGroup, string> = {
  whale:
    'M112 30c-4-9-18-15-40-15-20 0-38 5-52 11l-8-9c-3-2-6 0-5 3l4 10-5 9c-1 3 2 5 5 3l9-8c14 6 31 10 52 10 6 0 12-1 17-2' +
    'l-12 13c-2 3 1 5 4 3l18-17c8-3 13-7 13-11zM98 27a1.6 1.6 0 1 0 .1 0z',
  dolphin:
    'M116 33c-6-2-12-4-19-5-4-7-11-11-17-12 2 3 3 6 3 9-15-1-32 2-48 8l-14-10c-3-2-6 1-4 4l7 11-7 11c-2 3 1 6 4 4l14-10' +
    'c13 4 27 6 40 6l-6 8c-1 2 1 4 3 3l13-10c8-1 18-4 27-9 2-1 2-2 4-2zM96 30a1.5 1.5 0 1 0 .1 0z',
  shark:
    'M118 33c-10-4-22-6-35-7l-9-16c-2-3-5-2-5 1l-1 14c-14 0-28 2-40 5L14 12c-2-2-5 0-4 3l6 16-8 15c-1 3 2 4 4 2l15-14' +
    'c10 3 22 5 35 6l-4 9c-1 2 1 4 3 3l11-11c14 0 30-2 46-8zM101 29a1.4 1.4 0 1 0 .1 0zM92 31v5M89 31v5',
  ray:
    'M60 10c-6 0-10 6-13 12C36 25 20 28 4 30c16 3 32 6 43 9 2 5 6 9 10 10l1 11h4l1-11c4-1 8-5 10-10 11-3 27-6 43-9' +
    '-16-2-32-5-43-8-3-6-7-12-13-12z',
  seaTurtle:
    'M60 12c-14 0-24 8-26 18-9-6-17-10-24-9-3 0-3 3-1 4l20 10c1 4 3 7 6 10l-12 9c-2 2 0 4 2 4l16-8c6 2 13 2 19 0l16 8' +
    'c2 0 4-2 2-4l-12-9c3-3 5-6 6-10l20-10c2-1 2-4-1-4-7-1-15 3-24 9-2-10-12-18-26-18zM104 30c0-4 4-7 9-6 3 1 3 11 0 12-5 1-9-2-9-6z',
  sirenian:
    'M104 30c0-9-14-15-34-15S30 20 20 26l-9-8c-7-5-12 6-9 12-3 6 2 17 9 12l9-8c10 6 26 11 50 11 4 0 8 0 11-1l-6 6' +
    'c-2 2 0 4 2 4l12-8c11-3 15-9 15-16zM98 27a1.5 1.5 0 1 0 .1 0z',
  fish:
    'M100 30c0-8-14-17-38-17-17 0-31 6-40 13L10 16c-3-2-6 0-5 3l4 11-4 11c-1 3 2 5 5 3l12-10c9 7 23 13 40 13 24 0 38-9 38-17z' +
    'M84 27a2 2 0 1 0 .1 0zM74 18c3 4 3 20 0 24',
  seabird:
    'M60 4c-6 0-10 5-10 11v4l-6 3 6 1c-6 8-9 18-9 27 0 5 4 8 9 8h4l-2 2h8l-1-2h2l-1 2h8l-2-2h4c5 0 9-3 9-8 0-12-6-26-14-34' +
    ' 0-1 1-3 1-5 0-6-4-9-6-9zM56 11a1.3 1.3 0 1 0 .1 0z',
};

@Component({
  selector: 'app-silhouette',
  template: `
    <svg viewBox="0 0 120 60" [attr.aria-hidden]="!label()" [attr.aria-label]="label()" role="img">
      <path [attr.d]="path()" fill-rule="evenodd" />
    </svg>
  `,
  styles: `
    :host { display: inline-block; line-height: 0; }
    svg { width: 100%; height: 100%; fill: currentColor; overflow: visible; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Silhouette {
  readonly group = input.required<SpeciesGroup>();
  readonly label = input<string | null>(null);

  protected readonly path = computed(() => PATHS[this.group()]);
}
