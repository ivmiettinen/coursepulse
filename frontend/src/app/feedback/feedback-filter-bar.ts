import { ChangeDetectionStrategy, Component, effect, input, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { FeedbackFilters, FeedbackRating, FeedbackSort, feedbackSortLabels } from './feedback.models';

@Component({
  selector: 'app-feedback-filter-bar',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule],
  templateUrl: './feedback-filter-bar.html',
  styleUrl: './feedback-filter-bar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeedbackFilterBar {
  readonly selectedSort = input<FeedbackSort>('submittedAt,desc');
  readonly appliedSearch = input('');
  readonly selectedRating = input<FeedbackRating | null>(null);
  readonly filtersChange = output<FeedbackFilters>();
  readonly sortChange = output<FeedbackSort>();
  protected readonly sortLabels = feedbackSortLabels;
  protected readonly sorts: readonly FeedbackSort[] = [
    'submittedAt,desc', 'submittedAt,asc', 'rating,desc', 'rating,asc',
  ];
  protected readonly sort = new FormControl<FeedbackSort>('submittedAt,desc', { nonNullable: true });
  protected readonly ratings: readonly FeedbackRating[] = [1, 2, 3, 4, 5];
  protected readonly filters = new FormGroup({
    search: new FormControl('', { nonNullable: true }),
    rating: new FormControl<FeedbackRating | null>(null),
  });

  constructor() {
    // Copy changed inputs into Reactive Forms without triggering valueChanges and another navigation.
    effect(() => {
      this.sort.setValue(this.selectedSort(), { emitEvent: false });
    });
    effect(() => {
      this.filters.controls.rating.setValue(this.selectedRating(), { emitEvent: false });
    });
    // Keep this separate: changing rating or sort must not overwrite an unfinished search draft.
    effect(() => {
      this.filters.controls.search.setValue(this.appliedSearch(), { emitEvent: false });
    });

    this.sort.valueChanges.pipe(takeUntilDestroyed()).subscribe((sort) => {
      this.sortChange.emit(sort);
    });
    this.filters.controls.rating.valueChanges.pipe(takeUntilDestroyed()).subscribe((rating) => {
      // A rating change uses the submitted search, not the current text field draft.
      this.filtersChange.emit({ search: this.appliedSearch(), rating });
    });
  }

  protected clearFilters(): void {
    this.filters.reset({ search: '', rating: null }, { emitEvent: false });
    this.filtersChange.emit({ search: '', rating: null });
  }

  protected submitSearch(): void {
    const search = this.filters.controls.search.value.trim();
    this.filtersChange.emit({ search, rating: this.filters.controls.rating.value });
  }
}
