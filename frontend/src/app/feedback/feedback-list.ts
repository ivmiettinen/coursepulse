import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { catchError, combineLatest, distinctUntilChanged, map, of, startWith, Subject, switchMap, tap } from 'rxjs';
import { FeedbackApi } from './feedback-api';
import { FeedbackFilterBar } from './feedback-filter-bar';
import { FeedbackFilters, FeedbackPageResponse, FeedbackQuery, FeedbackSort, feedbackSortLabels } from './feedback.models';
import { defaultFeedbackQuery, isSameFeedbackQuery } from './feedback-route-selection';

type FeedbackState =
  | { status: 'loading' }
  | { status: 'ready'; page: FeedbackPageResponse }
  | { status: 'error'; message: string };

const commentPreviewLength = 200;
const commentPreviewLines = 4;

function getCommentPreview(comment: string): string | null {
  const firstHiddenLineBreak = [...comment.matchAll(/\r\n|[\r\n\u2028\u2029]/g)][commentPreviewLines - 1];
  const firstLines = comment.slice(0, firstHiddenLineBreak?.index);
  const preview = Array.from(firstLines).slice(0, commentPreviewLength).join('');
  return preview === comment ? null : `${preview.trimEnd()}…`;
}

@Component({
  selector: 'app-feedback-list',
  imports: [DatePipe, NgTemplateOutlet, MatButtonModule, MatProgressBarModule, MatPaginatorModule, FeedbackFilterBar],
  templateUrl: './feedback-list.html',
  styleUrl: './feedback-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeedbackList {
  readonly selectedFeedbackQuery = input<Required<FeedbackQuery>>(defaultFeedbackQuery);
  readonly queryChange = output<Required<FeedbackQuery>>();
  readonly courseOfferingId = input.required<number>();

  private readonly feedbackApi = inject(FeedbackApi);
  private readonly reloadRequests = new Subject<void>();
  protected readonly feedbackTotalCount = signal(0);
  protected readonly sortLabels = feedbackSortLabels;
  protected readonly displayedResult = signal<{
    response: FeedbackPageResponse;
    isFiltered: boolean;
    sort: FeedbackSort;
  } | null>(null);

  protected readonly displayedFeedback = computed(() =>
    this.displayedResult()?.response.content.map((feedback) => ({
      ...feedback,
      commentPreview: feedback.comment === null ? null : getCommentPreview(feedback.comment),
    })) ?? [],
  );
  protected readonly expandedCommentIds = linkedSignal({
    source: this.displayedResult,
    computation: (): ReadonlySet<number> => new Set<number>(),
  });

  // Ignore unchanged queries, but let Retry repeat the request after an error.
  protected readonly state = toSignal(
    combineLatest({
      id: toObservable(this.courseOfferingId),
      retry: this.reloadRequests.pipe(startWith(null)),
      feedbackQuery: toObservable(this.selectedFeedbackQuery).pipe(distinctUntilChanged(isSameFeedbackQuery)),
    }).pipe(
      switchMap(({ id, feedbackQuery }) =>
        this.feedbackApi.getFeedback(id, feedbackQuery).pipe(
          tap((page) => {
            const isFiltered = feedbackQuery.search.trim().length > 0
              || feedbackQuery.rating !== null;
            this.feedbackTotalCount.set(page.totalElements);
            this.displayedResult.set({ response: page, isFiltered, sort: feedbackQuery.sort });
          }),
          map((page): FeedbackState => ({ status: 'ready', page })),
          catchError((error: unknown) =>
            of<FeedbackState>({
              status: 'error',
              message:
                error instanceof HttpErrorResponse && error.status === 404
                  ? 'This course offering could not be found.'
                  : 'We could not load the feedback. Please try again.',
            }),
          ),
          startWith<FeedbackState>({ status: 'loading' }),
        ),
      ),
    ),
    // Input signals become observable values asynchronously. Show loading meanwhile.
    { initialValue: { status: 'loading' } as FeedbackState },
  );

  reload(): void {
    this.reloadRequests.next();
  }

  protected retry(): void {
    this.reload();
  }

  protected toggleComment(feedbackId: number): void {
    this.expandedCommentIds.update((expandedIds) => {
      const nextExpandedIds = new Set(expandedIds);
      if (nextExpandedIds.has(feedbackId)) {
        nextExpandedIds.delete(feedbackId);
      } else {
        nextExpandedIds.add(feedbackId);
      }
      return nextExpandedIds;
    });
  }

  protected changePage(event: PageEvent): void {
    const currentQuery = this.selectedFeedbackQuery();
    const isPageSizeChanged = event.pageSize !== currentQuery.size;
    this.queryChange.emit({
      ...currentQuery,
      page: isPageSizeChanged ? 0 : event.pageIndex,
      size: event.pageSize,
    });
  }

  protected applyFilters(filters: FeedbackFilters): void {
    this.queryChange.emit({ ...this.selectedFeedbackQuery(), ...filters, page: 0 });
  }

  protected changeSort(sort: FeedbackSort): void {
    this.queryChange.emit({ ...this.selectedFeedbackQuery(), sort, page: 0 });
  }

  protected returnToFirstPage(): void {
    this.queryChange.emit({ ...this.selectedFeedbackQuery(), page: 0 });
  }
}
