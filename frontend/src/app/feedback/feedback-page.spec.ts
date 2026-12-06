import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { FeedbackFormLauncher } from './feedback-form-launcher';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { provideRouter, Router } from '@angular/router';
import { CourseOffering } from '../course/course-offering';
import { FeedbackPage } from './feedback-page';
import { FeedbackPageResponse } from './feedback.models';

describe('FeedbackPage', () => {
  const feedbackUrl = '/api/course-offerings/1/feedback?page=0&size=20&sort=submittedAt,desc';
  const emptyPage: FeedbackPageResponse = {
    content: [],
    page: 0,
    size: 20,
    totalElements: 0,
    totalPages: 0,
  };
  const feedback = (id: number) => ({
    id, rating: 5, comment: null, submittedAt: '2026-10-28T10:00:00Z',
  });
  const offering: CourseOffering = {
    id: 1,
    courseId: 1,
    courseCode: 'CS101',
    courseName: 'Introduction to Programming',
    academicYear: '2025-2026',
    period: 'Period 1',
  };
  let fixture: ComponentFixture<FeedbackPage>;
  let element: HTMLElement;
  let overlay: HTMLElement;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [FeedbackPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    await TestBed.inject(Router).navigateByUrl('/?offeringId=1');
    fixture = TestBed.createComponent(FeedbackPage);
    element = fixture.nativeElement as HTMLElement;
    overlay = TestBed.inject(OverlayContainer).getContainerElement();
    fixture.detectChanges();
    httpTesting.expectOne('/api/courses').flush([{ id: 1, code: 'CS101', name: offering.courseName }]);
    await fixture.whenStable();
  });

  afterEach(() => httpTesting.verify());

  it('loads course details before requesting feedback', async () => {
    expect(TestBed.inject(FeedbackFormLauncher).isFeedbackFormInitialized()).toBe(false);
    expect(element.querySelector('p[role="status"]')?.textContent).toContain(
      'Loading course details',
    );
    expect(element.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(element.querySelector('mat-progress-bar')?.getAttribute('aria-label')).toBe(
      'Loading course details',
    );
    httpTesting.expectNone('/api/course-offerings/1/feedback?page=0&size=20&sort=submittedAt,desc');
    await loadCourseDetails();
    expect(TestBed.inject(FeedbackFormLauncher).isFeedbackFormInitialized()).toBe(true);
    httpTesting.expectOne(feedbackUrl).flush(emptyPage);
  });

  it('renders the course name, code, academic year and period from the response', async () => {
    await loadCourseDetails();

    expect(element.querySelector('h1')?.textContent).toBe(offering.courseName);
    expect(Array.from(element.querySelectorAll('.offering-details dd'), (item) => item.textContent?.trim())).toEqual([
      offering.courseCode,
      offering.academicYear,
      offering.period,
    ]);
    httpTesting.expectOne(feedbackUrl).flush(emptyPage);
    await fixture.whenStable();
    expect(element.querySelector('[aria-busy="true"]')).toBeNull();
    expect(element.querySelector('[role="alert"]')).toBeNull();

    fixture.detectChanges();
    httpTesting.expectNone('/api/course-offerings/1');
  });

  it('explains when the course offering is not found', async () => {
    httpTesting.expectOne('/api/course-offerings/1').flush(null, {
      status: 404,
      statusText: 'Not Found',
    });
    await fixture.whenStable();

    expect(element.querySelector('[role="alert"]')?.textContent).toBe(
      'This course offering could not be found.',
    );
    expect(element.querySelector('button')?.textContent).toContain('Try again');
    expect(element.querySelector('dl')).toBeNull();
  });

  it.each(['server', 'network'])('shows a retry action after a %s error', async (failure) => {
    const request = httpTesting.expectOne('/api/course-offerings/1');
    if (failure === 'server') {
      request.flush(null, { status: 500, statusText: 'Internal Server Error' });
    } else {
      request.error(new ProgressEvent('error'));
    }
    await fixture.whenStable();

    expect(element.querySelector('[role="alert"]')?.textContent).toBe(
      'We could not load the course details. Please try again.',
    );
    expect(element.querySelector('button')?.textContent).toContain('Try again');
    expect(element.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('can retry repeatedly after failures and then display the course details', async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      httpTesting.expectOne('/api/course-offerings/1').flush(null, {
        status: 503,
        statusText: 'Service Unavailable',
      });
      await fixture.whenStable();

      const retry = element.querySelector('button');
      expect(retry).not.toBeNull();
      retry!.click();
      await fixture.whenStable();

      expect(element.querySelector('p[role="status"]')?.textContent).toContain(
        'Loading course details',
      );
      expect(element.querySelector('[role="alert"]')).toBeNull();
      expect(element.querySelector('button')).toBeNull();
    }

    await loadCourseDetails();

    expect(element.querySelector('h1')?.textContent).toBe(offering.courseName);
    httpTesting.expectOne(feedbackUrl).flush(emptyPage);
  });

  async function loadCourseDetails(): Promise<void> {
    httpTesting.expectOne('/api/course-offerings/1').flush(offering);
    httpTesting.expectOne('/api/courses/1/offerings').flush([offering, { ...offering, id: 2 }]);
    await fixture.whenStable();
    httpTesting.expectOne('/api/course-offerings/1/feedback-summary').flush({
      totalFeedback: 1, averageRating: 5,
      ratingDistribution: [
        { rating: 1, count: 0 },
        { rating: 2, count: 0 },
        { rating: 3, count: 0 },
        { rating: 4, count: 0 },
        { rating: 5, count: 1 },
      ],
    });
    await fixture.whenStable();
  }

  async function loadPaginatedFeedback(): Promise<MatPaginatorHarness> {
    await loadCourseDetails();
    httpTesting.expectOne(feedbackUrl).flush({
      ...emptyPage, totalElements: 43, totalPages: 3,
      content: Array.from({ length: 20 }, (_, index) => feedback(index + 1)),
    });
    return TestbedHarnessEnvironment.loader(fixture).getHarness(MatPaginatorHarness);
  }

  it('keeps both paginators in sync when navigating and changing page size', async () => {
    const paginator = await loadPaginatedFeedback();
    const paginators = await TestbedHarnessEnvironment.loader(fixture).getAllHarnesses(MatPaginatorHarness);
    expect(paginators.length).toBe(2);
    const bottomPaginator = paginators[1];
    expect(await paginator.getPageSize()).toBe(20);
    expect(await paginator.getRangeLabel()).toBe('1 – 20 of 43');
    expect(await paginator.isPreviousPageDisabled()).toBe(true);
    await paginator.goToLastPage();
    expect(TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams)
      .toEqual({ offeringId: '1', page: '2' });
    httpTesting.expectOne('/api/course-offerings/1/feedback?page=2&size=20&sort=submittedAt,desc').flush({
      ...emptyPage, page: 2, totalElements: 43, totalPages: 3,
      content: [41, 42, 43].map(feedback),
    });
    await fixture.whenStable();
    expect(element.querySelector('p[role="status"]')?.textContent).toContain('Showing 41–43 of 43');
    expect(await paginator.isNextPageDisabled()).toBe(true);
    expect(await bottomPaginator.getRangeLabel()).toBe('41 – 43 of 43');
    expect(await bottomPaginator.isNextPageDisabled()).toBe(true);
    await bottomPaginator.setPageSize(10);
    expect(TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams)
      .toEqual({ offeringId: '1', size: '10' });
    httpTesting.expectOne('/api/course-offerings/1/feedback?page=0&size=10&sort=submittedAt,desc').flush({
      ...emptyPage, size: 10, totalElements: 43, totalPages: 5,
      content: Array.from({ length: 10 }, (_, index) => feedback(index + 1)),
    });
    await fixture.whenStable();
    for (const control of paginators) {
      expect(await control.getPageSize()).toBe(10);
      expect(await control.getRangeLabel()).toBe('1 – 10 of 43');
      expect(await control.isPreviousPageDisabled()).toBe(true);
    }
    await bottomPaginator.goToNextPage();
    httpTesting.expectOne('/api/course-offerings/1/feedback?page=1&size=10&sort=submittedAt,desc').flush({
      ...emptyPage, page: 1, size: 10, totalElements: 43, totalPages: 5,
      content: Array.from({ length: 10 }, (_, index) => feedback(index + 11)),
    });
    await fixture.whenStable();
    expect(await paginator.getRangeLabel()).toBe('11 – 20 of 43');
    httpTesting.expectNone('/api/course-offerings/1');
  });


  it('shows feedback loading independently of the course heading', async () => {
    await loadCourseDetails();
    expect(element.querySelector('h1')?.textContent).toBe(offering.courseName);
    expect(element.querySelector('p[role="status"]')?.textContent).toContain('Loading feedback');
    expect(element.querySelector('app-feedback-list [aria-busy="true"]')).not.toBeNull();
    httpTesting.expectOne({ method: 'GET', url: feedbackUrl }).flush(emptyPage);
  });

  it('renders feedback in API order, a null comment and a UTC submission date', async () => {
    await loadCourseDetails();
    const comment = '<strong>Useful exercises</strong>\nClear examples.';
    httpTesting.expectOne(feedbackUrl).flush({
      ...emptyPage,
      content: [
        { id: 12, rating: 4, comment, submittedAt: '2026-10-28T23:30:00Z' },
        { id: 11, rating: 2, comment: null, submittedAt: '2026-10-27T09:00:00Z' },
      ],
      totalElements: 23,
      totalPages: 2,
    } satisfies FeedbackPageResponse);
    await fixture.whenStable();

    const rows = element.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].querySelector('td')?.textContent).toBe('4 / 5');
    expect(rows[0].querySelector('.comment')?.textContent).toBe(comment);
    expect(rows[0].querySelector('.comment strong')).toBeNull();
    expect(rows[1].querySelector('.comment')?.textContent).toBe('No comment provided.');
    expect(rows[0].querySelector('time')?.textContent).toBe('Oct 28, 2026');
    expect(rows[0].querySelector('time')?.getAttribute('datetime')).toBe('2026-10-28T23:30:00Z');
    expect(element.querySelector('p[role="status"]')?.textContent).toContain('Showing 1–2 of 23');
    const description = element.querySelector('#feedback-description')!;
    const topPagination = element.querySelector('.top-pagination')!;
    const table = element.querySelector('table')!;
    expect(description.textContent).toContain('UTC');
    expect(table.getAttribute('aria-labelledby')).toBe(description.id);
    expect(description.nextElementSibling).toBe(topPagination);
    expect(topPagination.nextElementSibling).toBe(table);
    const cards = element.querySelectorAll('.feedback-cards li');
    expect(cards.length).toBe(2);
    expect(cards[0].textContent).toContain('4 / 5');
    expect(cards[0].querySelector('.comment')?.textContent).toBe(comment);
    expect(cards[0].querySelector('.comment strong')).toBeNull();
    expect(cards[1].querySelector('.comment')?.textContent).toBe('No comment provided.');
    expect(cards[0].querySelector('time')?.textContent).toMatch(/11:30:00\sPM/);
    expect(cards[0].querySelector('time')?.getAttribute('datetime')).toBe('2026-10-28T23:30:00Z');
    httpTesting.expectNone('/api/course-offerings/1');
  });

  it('expands only the chosen long comment in both layouts without navigating', async () => {
    await loadCourseDetails();
    const fourLines = 'Line one\r\nLine two\r\nLine three\r\nLine four';
    const fullComment = fourLines + '\r\n<strong>Line five</strong>';
    const first200Characters = 'a'.repeat(199) + '😊';
    httpTesting.expectOne(feedbackUrl).flush({
      ...emptyPage,
      content: [
        { ...feedback(1), comment: fullComment },
        { ...feedback(2), comment: first200Characters + 'end' },
        { ...feedback(3), comment: fourLines },
        { ...feedback(4), comment: first200Characters },
        feedback(5),
      ],
      totalElements: 5,
      totalPages: 1,
    } satisfies FeedbackPageResponse);
    await fixture.whenStable();

    const toggles = element.querySelectorAll<HTMLButtonElement>('.comment-toggle');
    expect(toggles).toHaveLength(4);
    const [tableToggle, otherTableToggle, cardToggle] = toggles;
    const controlledComment = (button: HTMLButtonElement) =>
      element.querySelector('#' + button.getAttribute('aria-controls'))!;
    const tableComment = controlledComment(tableToggle);
    const cardComment = controlledComment(cardToggle);
    expect(tableComment.id).not.toBe(cardComment.id);
    expect(tableComment.textContent).toBe(fourLines + '…');
    expect(cardComment.textContent).toBe(fourLines + '…');
    expect(controlledComment(otherTableToggle).textContent).toBe(first200Characters + '…');
    expect(tableToggle.getAttribute('aria-expanded')).toBe('false');

    tableToggle.click();
    await fixture.whenStable();
    expect(tableComment.textContent).toBe(fullComment);
    expect(cardComment.textContent).toBe(fullComment);
    expect(tableComment.querySelector('strong')).toBeNull();
    expect(tableToggle.textContent).toBe('Show less');
    expect(cardToggle.getAttribute('aria-expanded')).toBe('true');
    expect(otherTableToggle.getAttribute('aria-expanded')).toBe('false');

    cardToggle.click();
    await fixture.whenStable();
    expect(tableComment.textContent).toBe(fourLines + '…');
    expect(cardToggle.textContent).toBe('Show more');
    expect(tableToggle.getAttribute('aria-expanded')).toBe('false');
    expect(TestBed.inject(Router).url).toBe('/?offeringId=1');
  });

  it('collapses previously expanded comments when returning to a feedback page', async () => {
    await loadCourseDetails();
    const firstPage: FeedbackPageResponse = {
      ...emptyPage,
      content: Array.from({ length: 20 }, (_, index) => ({
        ...feedback(index + 1), comment: 'a'.repeat(201),
      })),
      totalElements: 21,
      totalPages: 2,
    };
    httpTesting.expectOne(feedbackUrl).flush(firstPage);
    await fixture.whenStable();
    const commentToggle = () => element.querySelector<HTMLButtonElement>('.feedback-table .comment-toggle')!;
    commentToggle().click();
    await fixture.whenStable();
    expect(commentToggle().getAttribute('aria-expanded')).toBe('true');

    const paginator = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatPaginatorHarness);
    await paginator.goToNextPage();
    httpTesting.expectOne(feedbackUrl.replace('page=0', 'page=1')).flush({
      ...firstPage, page: 1, content: [feedback(21)],
    } satisfies FeedbackPageResponse);
    await paginator.goToPreviousPage();
    httpTesting.expectOne(feedbackUrl).flush(firstPage);
    await fixture.whenStable();
    expect(commentToggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('shows an empty state instead of an empty table', async () => {
    await loadCourseDetails();
    httpTesting.expectOne(feedbackUrl).flush(emptyPage);
    await fixture.whenStable();
    expect(element.querySelector('p[role="status"]')?.textContent).toContain('No feedback yet');
    expect(element.querySelector('table')).toBeNull();
    expect(element.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it.each(['server', 'network', 'not-found'])(
    'retries feedback after repeated %s errors without reloading course details',
    async (failure) => {
      await loadCourseDetails();
      for (let attempt = 0; attempt < 2; attempt++) {
        const request = httpTesting.expectOne(feedbackUrl);
        if (failure === 'network') {
          request.error(new ProgressEvent('error'));
        } else {
          request.flush(null, {
            status: failure === 'not-found' ? 404 : 503,
            statusText: failure === 'not-found' ? 'Not Found' : 'Service Unavailable',
          });
        }
        await fixture.whenStable();
        expect(element.querySelector('[role="alert"]')?.textContent).toBe(
          failure === 'not-found'
            ? 'This course offering could not be found.'
            : 'We could not load the feedback. Please try again.',
        );
        expect(element.querySelector('h1')?.textContent).toBe(offering.courseName);
        element.querySelector<HTMLButtonElement>('app-feedback-list .loading-indicator button')!.click();
        await fixture.whenStable();
        expect(element.querySelector('p[role="status"]')?.textContent).toContain('Loading feedback');
        expect(element.querySelector('[role="alert"]')).toBeNull();
        httpTesting.expectNone('/api/course-offerings/1');
      }
      httpTesting.expectOne(feedbackUrl).flush(emptyPage);
      await fixture.whenStable();
      expect(element.querySelector('p[role="status"]')?.textContent).toContain('No feedback yet');
    },
  );

  it('cancels feedback loading when the page is destroyed', async () => {
    await loadCourseDetails();
    const request = httpTesting.expectOne(feedbackUrl);
    fixture.destroy();
    expect(request.cancelled).toBe(true);
  });

  it('keeps the summary independent of list filtering and retries it for a new offering', async () => {
    await loadCourseDetails();
    httpTesting.expectOne(feedbackUrl).flush(emptyPage);
    await fixture.whenStable();
    // Filtering affects only the list; the summary still describes the whole offering.
    const search = element.querySelector<HTMLInputElement>('app-feedback-filter-bar input')!;
    search.value = 'clear';
    search.dispatchEvent(new Event('input'));
    element.querySelector<HTMLFormElement>('app-feedback-filter-bar form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    httpTesting.expectOne((request) => request.url.endsWith('/feedback') && request.params.get('search') === 'clear')
      .flush(emptyPage);
    httpTesting.expectNone('/api/course-offerings/1/feedback-summary');
    expect(element.querySelector('app-feedback-summary')?.textContent).toContain('5.0 / 5');

    // A new offering needs both requests; a summary failure must not hide the list.
    await TestBed.inject(Router).navigateByUrl('/?offeringId=2');
    await fixture.whenStable();
    httpTesting.expectOne('/api/course-offerings/2').flush({ ...offering, id: 2 });
    await fixture.whenStable();
    const summaryRequest = httpTesting.expectOne('/api/course-offerings/2/feedback-summary');
    httpTesting.expectOne('/api/course-offerings/2/feedback?page=0&size=20&sort=submittedAt,desc').flush(emptyPage);
    summaryRequest.flush(null, { status: 503, statusText: 'Service Unavailable' });
    await fixture.whenStable();
    expect(element.querySelector('app-feedback-list')?.textContent).toContain('No feedback yet');
    // Retrying the summary must not reload the already available list.
    element.querySelector<HTMLButtonElement>('app-feedback-summary button')!.click();
    await fixture.whenStable();
    httpTesting.expectOne('/api/course-offerings/2/feedback-summary').flush({
      totalFeedback: 0, averageRating: null,
      ratingDistribution: [1, 2, 3, 4, 5].map((rating) => ({ rating, count: 0 })),
    });
    httpTesting.expectNone((request) => request.url.endsWith('/feedback'));
  });

  it('cancels an in-flight request when the page is destroyed', () => {
    const request = httpTesting.expectOne('/api/course-offerings/1');

    fixture.destroy();

    expect(request.cancelled).toBe(true);
  });

  async function openFeedbackForm(): Promise<void> {
    await loadCourseDetails();
    httpTesting.expectOne(feedbackUrl).flush(emptyPage);
    await fixture.whenStable();
    TestBed.inject(FeedbackFormLauncher).open();
    await fixture.whenStable();
  }

  function submitFeedbackForm(): void {
    overlay.querySelector<HTMLFormElement>('#feedback-form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  function setComment(comment: string): void {
    const textarea = overlay.querySelector<HTMLTextAreaElement>('#feedback-form textarea')!;
    textarea.value = comment;
    textarea.dispatchEvent(new Event('input'));
  }

  async function selectFeedbackRating(): Promise<void> {
    const rating = await TestbedHarnessEnvironment.documentRootLoader(fixture)
      .getHarness(MatSelectHarness.with({ selector: '#feedback-form mat-select' }));
    await rating.clickOptions({ text: '4 / 5' });
  }

  it('requires a rating and a nonblank comment of at most 2000 characters including whitespace', async () => {
    await openFeedbackForm();
    submitFeedbackForm();
    await fixture.whenStable();
    expect(overlay.querySelector('#feedback-form')?.textContent).toContain('Select a rating');
    expect(overlay.querySelector('#feedback-form')?.textContent).toContain('Enter a comment');
    await selectFeedbackRating();
    for (const comment of [' \n\t\u2003', 'a'.repeat(2001)]) {
      setComment(comment);
      submitFeedbackForm();
      await fixture.whenStable();
      httpTesting.expectNone((request) => request.method === 'POST');
    }
    setComment(' \u2003' + 'a'.repeat(1996) + '\n ');
    await fixture.whenStable();
    expect(overlay.querySelector('#comment-count')?.textContent).toContain('2000 / 2000 characters');
    expect(overlay.querySelector<HTMLTextAreaElement>('textarea')!.maxLength).toBe(2000);
    submitFeedbackForm();
    const request = httpTesting.expectOne({ method: 'POST', url: '/api/course-offerings/1/feedback' });
    expect(request.request.body).toEqual({ rating: 4, comment: 'a'.repeat(1996) });
    request.flush(null, { status: 503, statusText: 'Service Unavailable' });
  });

  it('locks submission and selections, preserves failed input and retries successfully', async () => {
    await openFeedbackForm();
    await selectFeedbackRating();
    setComment(' Useful examples. ');
    submitFeedbackForm();
    await fixture.whenStable();
    const request = httpTesting.expectOne({ method: 'POST', url: '/api/course-offerings/1/feedback' });
    submitFeedbackForm();
    httpTesting.expectNone((candidate) => candidate.method === 'POST');
    const selects = await TestbedHarnessEnvironment.documentRootLoader(fixture).getAllHarnesses(MatSelectHarness.with({ selector: '.course-selection mat-select' }));
    for (const select of selects) expect(await select.isDisabled()).toBe(true);
    expect(overlay.querySelector<HTMLTextAreaElement>('#feedback-form textarea')!.disabled).toBe(true);
    expect(overlay.querySelector<HTMLButtonElement>('#feedback-form button[type="submit"]')!.disabled).toBe(true);
    expect(overlay.querySelector<HTMLButtonElement>('#feedback-form button[type="button"]')!.disabled).toBe(true);
    expect(TestBed.inject(FeedbackFormLauncher).isSubmitting()).toBe(true);
    request.error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(overlay.querySelector<HTMLTextAreaElement>('#feedback-form textarea')!.value).toBe(' Useful examples. ');
    expect(overlay.querySelector('#feedback-form [role="alert"]')?.textContent).toContain('Please try again');
    const selectedRating = await TestbedHarnessEnvironment.documentRootLoader(fixture)
      .getHarness(MatSelectHarness.with({ selector: '#feedback-form mat-select' }));
    expect(await selectedRating.getValueText()).toBe('4 / 5');
    submitFeedbackForm();
    const closed = firstValueFrom(TestBed.inject(MatDialog).openDialogs[0].afterClosed());
    httpTesting.expectOne({ method: 'POST', url: '/api/course-offerings/1/feedback' }).flush({
      ...feedback(50), rating: 4, comment: 'Useful examples.',
    }, { status: 201, statusText: 'Created' });
    await closed;
    await fixture.whenStable();
    httpTesting.expectOne(feedbackUrl).flush(emptyPage);
    httpTesting.expectOne('/api/course-offerings/1/feedback-summary').flush({
      totalFeedback: 2, averageRating: 4.5, ratingDistribution: [],
    });
    expect(element.querySelector('app-feedback-form [role="status"]')?.textContent).toContain('has been saved');
    TestBed.inject(FeedbackFormLauncher).open();
    await fixture.whenStable();
    expect(overlay.querySelector<HTMLTextAreaElement>('#feedback-form textarea')!.value).toBe('');
    const rating = await TestbedHarnessEnvironment.documentRootLoader(fixture)
      .getHarness(MatSelectHarness.with({ selector: '#feedback-form mat-select' }));
    expect(await rating.getValueText()).toBe('');
  });

  it('keeps the draft when the dialog is closed and reopened', async () => {
    await openFeedbackForm();
    await selectFeedbackRating();
    setComment('Unfinished example.');
    await fixture.whenStable();
    expect(overlay.querySelector('#comment-count')?.textContent).toContain('19 / 2000');
    const closed = firstValueFrom(TestBed.inject(MatDialog).openDialogs[0].afterClosed());
    overlay.querySelector<HTMLButtonElement>('#feedback-form button[type="button"]')!.click();
    await closed;
    await fixture.whenStable();
    expect(overlay.querySelector('#feedback-form')).toBeNull();
    TestBed.inject(FeedbackFormLauncher).open();
    await fixture.whenStable();
    expect(overlay.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('Unfinished example.');
    const rating = await TestbedHarnessEnvironment.documentRootLoader(fixture)
      .getHarness(MatSelectHarness.with({ selector: '#feedback-form mat-select' }));
    expect(await rating.getValueText()).toBe('4 / 5');
    httpTesting.expectNone((request) => request.method === 'POST');
  });

  it('refreshes the current query after saving, keeps the search draft and retries reads without another POST', async () => {
    await openFeedbackForm();
    const router = TestBed.inject(Router);
    const url = '/?offeringId=1&search=examples&rating=4&sort=rating,asc&page=1&size=10';
    await router.navigateByUrl(url);
    await fixture.whenStable();
    const listUrl = '/api/course-offerings/1/feedback?page=1&size=10&sort=rating,asc&search=examples&rating=4';
    httpTesting.expectOne(listUrl).flush({ ...emptyPage, page: 1, size: 10 });
    const search = element.querySelector<HTMLInputElement>('app-feedback-filter-bar input')!;
    search.value = 'unfinished draft';
    search.dispatchEvent(new Event('input'));
    await selectFeedbackRating();
    setComment('Example feedback.');
    submitFeedbackForm();
    httpTesting.expectOne({ method: 'POST', url: '/api/course-offerings/1/feedback' }).flush(feedback(50));
    await fixture.whenStable();
    expect(router.url).toBe(url);
    expect(search.value).toBe('unfinished draft');
    httpTesting.expectOne(listUrl).flush(null, { status: 503, statusText: 'Service Unavailable' });
    httpTesting.expectOne('/api/course-offerings/1/feedback-summary')
      .flush(null, { status: 503, statusText: 'Service Unavailable' });
    await fixture.whenStable();
    element.querySelector<HTMLButtonElement>('app-feedback-list .loading-indicator button')!.click();
    element.querySelector<HTMLButtonElement>('app-feedback-summary button')!.click();
    await fixture.whenStable();
    httpTesting.expectOne(listUrl).flush({ ...emptyPage, page: 1, size: 10 });
    httpTesting.expectOne('/api/course-offerings/1/feedback-summary').flush({
      totalFeedback: 2, averageRating: 4.5, ratingDistribution: [],
    });
    httpTesting.expectNone((request) => request.method === 'POST');
    expect(search.value).toBe('unfinished draft');
  });

  it('discards the offering draft and ignores its pending response when navigation changes the offering', async () => {
    await openFeedbackForm();
    await selectFeedbackRating();
    setComment('Old offering draft.');
    submitFeedbackForm();
    const request = httpTesting.expectOne({ method: 'POST', url: '/api/course-offerings/1/feedback' });
    await TestBed.inject(Router).navigateByUrl('/?offeringId=2');
    await fixture.whenStable();
    expect(request.cancelled).toBe(true);
    expect(TestBed.inject(FeedbackFormLauncher).isFeedbackFormInitialized()).toBe(false);
    httpTesting.expectOne('/api/course-offerings/2').flush({ ...offering, id: 2 });
    await fixture.whenStable();
    httpTesting.expectOne('/api/course-offerings/2/feedback?page=0&size=20&sort=submittedAt,desc').flush(emptyPage);
    httpTesting.expectOne('/api/course-offerings/2/feedback-summary').flush({
      totalFeedback: 0, averageRating: null, ratingDistribution: [],
    });
    TestBed.inject(FeedbackFormLauncher).open();
    await fixture.whenStable();
    expect(overlay.querySelector<HTMLTextAreaElement>('#feedback-form textarea')!.value).toBe('');
    expect(element.querySelector('app-feedback-form [role="status"]')?.textContent).not.toContain('saved');
    expect(overlay.querySelector<HTMLButtonElement>('#feedback-form button[type="submit"]')!.disabled).toBe(false);
  });
});
