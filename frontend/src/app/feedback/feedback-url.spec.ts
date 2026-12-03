import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom } from 'rxjs';
import { routes } from '../app.routes';
import { CourseOffering } from '../course/course-offering';
import { FeedbackPage } from './feedback-page';
import { defaultFeedbackQuery } from './feedback-route-selection';
import { FeedbackQuery } from './feedback.models';

describe('Feedback URL state', () => {
  const offering: CourseOffering = {
    id: 1, courseId: 1, courseCode: 'CS101', courseName: 'Introduction to Programming',
    academicYear: '2025-2026', period: 'Period 1',
  };
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideLocationMocks(), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  async function open(url: string): Promise<void> {
    await harness.navigateByUrl(url, FeedbackPage);
    await harness.fixture.whenStable();
    http.expectOne('/api/courses').flush([{ id: 1, code: 'CS101', name: offering.courseName }]);
    http.expectOne('/api/course-offerings/1').flush(offering);
    http.expectOne('/api/courses/1/offerings').flush([offering, { ...offering, id: 2, academicYear: '2026-2027' }]);
    await flushSummary(1);
  }

  async function flushSummary(id: number): Promise<void> {
    await harness.fixture.whenStable();
    http.expectOne(`/api/course-offerings/${id}/feedback-summary`).flush({
      totalFeedback: 26, averageRating: 4,
      ratingDistribution: [1, 2, 3, 4, 5].map((rating) => ({ rating, count: rating === 4 ? 26 : 0 })),
    });
    await harness.fixture.whenStable();
  }

  async function flushFeedback(query: Required<FeedbackQuery>, id = 1): Promise<void> {
    const request = http.expectOne((request) => request.url === `/api/course-offerings/${id}/feedback`);
    expect(request.request.params.get('page')).toBe(String(query.page));
    expect(request.request.params.get('size')).toBe(String(query.size));
    expect(request.request.params.get('sort')).toBe(query.sort);
    expect(request.request.params.get('search')).toBe(query.search || null);
    expect(request.request.params.get('rating')).toBe(query.rating === null ? null : String(query.rating));
    const count = Math.max(0, Math.min(query.size, 26 - query.page * query.size));
    request.flush({
      page: query.page, size: query.size, totalElements: 26, totalPages: Math.ceil(26 / query.size),
      content: Array.from({ length: count }, (_, index) => ({
        id: query.page * query.size + index + 1, rating: 4, comment: 'Useful exercises', submittedAt: '2026-10-28T10:00:00Z',
      })),
    });
    await harness.fixture.whenStable();
  }

  function queryParams(): Record<string, string> {
    return router.parseUrl(router.url).queryParams;
  }

  async function navigateHistory(direction: 'back' | 'forward'): Promise<void> {
    const navigation = firstValueFrom(router.events.pipe(filter((event) => event instanceof NavigationEnd)));
    TestBed.inject(Location)[direction]();
    await navigation;
    await harness.fixture.whenStable();
  }

  it('opens a shared query through the default offering redirect and restores its controls', async () => {
    const query = { page: 1, size: 10, search: 'C++ & 100%_ä', rating: 4, sort: 'rating,asc' } as const;
    await open('/feedback?page=1&size=10&search=C%2B%2B%20%26%20100%25_%C3%A4&rating=4&sort=rating,asc');
    await flushFeedback(query);
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const search = await loader.getHarness(MatInputHarness);
    const rating = await loader.getHarness(MatSelectHarness.with({ selector: '.filter-options mat-select' }));
    const sort = await loader.getHarness(MatSelectHarness.with({ selector: '.filter-options mat-form-field:last-child mat-select' }));
    expect(await search.getValue()).toBe(query.search);
    expect(await rating.getValueText()).toBe('4 / 5');
    expect(await sort.getValueText()).toBe('Lowest rating first');
    for (const paginator of await loader.getAllHarnesses(MatPaginatorHarness)) {
      expect(await paginator.getPageSize()).toBe(10);
      expect(await paginator.getRangeLabel()).toBe('11 – 20 of 26');
    }
    expect(queryParams()).toEqual({ offeringId: '1', page: '1', size: '10', search: query.search, rating: '4', sort: 'rating,asc' });
  });

  it('preserves filters when resolving a shared course link to its first offering', async () => {
    await harness.navigateByUrl('/feedback?courseId=1&search=exercises&rating=4&size=10', FeedbackPage);
    http.expectOne('/api/courses').flush([{ id: 1, code: 'CS101', name: offering.courseName }]);
    http.expectOne('/api/courses/1/offerings').flush([offering]);
    await harness.fixture.whenStable();
    http.expectOne('/api/course-offerings/1').flush(offering);
    await flushSummary(1);
    await flushFeedback({ ...defaultFeedbackQuery, search: 'exercises', rating: 4, size: 10 });
    expect(queryParams()).toEqual({ offeringId: '1', search: 'exercises', rating: '4', size: '10' });
  });

  it('applies search only on submit, resets paging and keeps drafts out of rating changes', async () => {
    await open('/feedback?offeringId=1&page=1&size=10');
    await flushFeedback({ ...defaultFeedbackQuery, page: 1, size: 10 });
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const search = await loader.getHarness(MatInputHarness);
    await search.setValue(' exercises ');
    expect(queryParams()['search']).toBeUndefined();
    http.expectNone((request) => request.url.endsWith('/feedback'));
    const submit = await loader.getHarness(MatButtonHarness.with({ text: 'Search' }));
    await submit.click();
    const applied = { ...defaultFeedbackQuery, size: 10, search: 'exercises' };
    await flushFeedback(applied);
    expect(queryParams()).toEqual({ offeringId: '1', size: '10', search: 'exercises' });
    await search.setValue('unfinished draft');
    const rating = await loader.getHarness(MatSelectHarness.with({ selector: '.filter-options mat-select' }));
    await rating.open();
    await rating.clickOptions({ text: '4 / 5' });
    await flushFeedback({ ...applied, rating: 4 });
    expect(await search.getValue()).toBe('unfinished draft');
    expect(queryParams()['search']).toBe('exercises');
    const clearFilters = await loader.getHarness(MatButtonHarness.with({ text: 'Clear filters' }));
    await clearFilters.click();
    await flushFeedback({ ...defaultFeedbackQuery, size: 10 });
    expect(await search.getValue()).toBe('');
    expect(queryParams()).toEqual({ offeringId: '1', size: '10' });
  });

  it('restores filters, sort and pagination with Back and Forward without reloading the summary', async () => {
    await open('/feedback?offeringId=1');
    await flushFeedback(defaultFeedbackQuery);
    const url = '/feedback?offeringId=1&search=exercises&rating=4&sort=rating,asc&size=10&page=1';
    const query = { ...defaultFeedbackQuery, search: 'exercises', rating: 4, sort: 'rating,asc', size: 10, page: 1 } as const;
    await harness.navigateByUrl(url, FeedbackPage);
    await flushFeedback(query);
    await navigateHistory('back');
    await flushFeedback(defaultFeedbackQuery);
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const search = await loader.getHarness(MatInputHarness);
    const paginator = await loader.getHarness(MatPaginatorHarness);
    const rating = await loader.getHarness(MatSelectHarness.with({ selector: '.filter-options mat-select' }));
    const sort = await loader.getHarness(MatSelectHarness.with({ selector: '.filter-options mat-form-field:last-child mat-select' }));
    expect(await search.getValue()).toBe('');
    expect(await paginator.getPageSize()).toBe(20);
    await navigateHistory('forward');
    await flushFeedback(query);
    expect(await search.getValue()).toBe('exercises');
    expect(await paginator.getRangeLabel()).toBe('11 – 20 of 26');
    expect(await rating.getValueText()).toBe('4 / 5');
    expect(await sort.getValueText()).toBe('Lowest rating first');
    http.expectNone('/api/course-offerings/1/feedback-summary');
    http.expectNone('/api/course-offerings/1');
  });

  it('resets filters for a different offering but preserves size and sort, and Back restores the previous query', async () => {
    const query = { ...defaultFeedbackQuery, search: 'exercises', rating: 4, size: 10, page: 1, sort: 'rating,asc' } as const;
    await open('/feedback?offeringId=1&search=exercises&rating=4&size=10&page=1&sort=rating,asc');
    await flushFeedback(query);
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const selection = await loader.getHarness(MatSelectHarness.with({ selector: '.course-selection mat-form-field:last-child mat-select' }));
    await selection.open();
    await selection.clickOptions({ text: '2026-2027 — Period 1' });
    expect(queryParams()).toEqual({ offeringId: '2', size: '10', sort: 'rating,asc' });
    http.expectOne('/api/course-offerings/2').flush({ ...offering, id: 2, academicYear: '2026-2027' });
    await flushSummary(2);
    await flushFeedback({ ...defaultFeedbackQuery, size: 10, sort: 'rating,asc' }, 2);
    await navigateHistory('back');
    http.expectOne('/api/course-offerings/1').flush(offering);
    await flushSummary(1);
    await flushFeedback(query);
    const search = await loader.getHarness(MatInputHarness);
    expect(await search.getValue()).toBe('exercises');
  });

  it('uses safe defaults for malformed links and can return from an empty page', async () => {
    await open('/feedback?offeringId=1&size=bad&page=-1&rating=99&sort=invalid');
    await flushFeedback(defaultFeedbackQuery);
    await harness.navigateByUrl('/feedback?offeringId=1&page=99', FeedbackPage);
    await flushFeedback({ ...defaultFeedbackQuery, page: 99 });
    expect(harness.routeNativeElement?.textContent).toContain('No feedback on this page.');
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const firstPage = await loader.getHarness(MatButtonHarness.with({ text: 'Return to first page' }));
    await firstPage.click();
    await flushFeedback(defaultFeedbackQuery);
    expect(queryParams()).toEqual({ offeringId: '1' });
  });

  it('resets the page when sorting, cancels superseded queries and skips repeated searches', async () => {
    await open('/feedback?offeringId=1&page=1&size=10');
    await flushFeedback({ ...defaultFeedbackQuery, page: 1, size: 10 });
    const loader = TestbedHarnessEnvironment.loader(harness.fixture);
    const sort = await loader.getHarness(MatSelectHarness.with({ selector: '.filter-options mat-form-field:last-child mat-select' }));
    await sort.open();
    await sort.clickOptions({ text: 'Highest rating first' });
    expect(queryParams()).toEqual({ offeringId: '1', size: '10', sort: 'rating,desc' });
    const superseded = http.expectOne('/api/course-offerings/1/feedback?page=0&size=10&sort=rating,desc');
    const search = await loader.getHarness(MatInputHarness);
    await search.setValue('exercises');
    const submit = await loader.getHarness(MatButtonHarness.with({ text: 'Search' }));
    await submit.click();
    expect(superseded.cancelled).toBe(true);
    await flushFeedback({ ...defaultFeedbackQuery, size: 10, sort: 'rating,desc', search: 'exercises' });
    await submit.click();
    http.expectNone((request) => request.url.endsWith('/feedback'));
    http.expectNone('/api/course-offerings/1/feedback-summary');
  });
});
