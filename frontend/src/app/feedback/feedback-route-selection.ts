import { ParamMap, Params } from '@angular/router';
import { FeedbackQuery, FeedbackRating, FeedbackSort } from './feedback.models';

const MAX_SEARCH_LENGTH = 200;// Match the backend's 200-character limit for search text.

export const defaultFeedbackQuery: Required<FeedbackQuery> = {
  page: 0, size: 20, search: '', rating: null, sort: 'submittedAt,desc',
};

export function parseFeedbackQueryParams(params: ParamMap): Required<FeedbackQuery> {
  const requestedSize = parseNonNegativeInteger(params.get('size'));
  let size = defaultFeedbackQuery.size;
  if (requestedSize !== null && [10, 20, 50].includes(requestedSize)) {
    size = requestedSize;
  }

  const requestedPage = parseNonNegativeInteger(params.get('page'));
  let page = defaultFeedbackQuery.page;
  if (requestedPage !== null) {
    page = requestedPage;
  }

  return {
    page, size,
    search: (params.get('search') ?? '').trim().slice(0, MAX_SEARCH_LENGTH),
    rating: parseRating(params.get('rating')),
    sort: parseSort(params.get('sort')),
  };
}

export function feedbackQueryToParams(query: Required<FeedbackQuery>): Params {
  // Null removes a previous value when merging query parameters. Omit defaults from shared URLs.
  return {
    page: query.page === 0 ? null : query.page,
    size: query.size === defaultFeedbackQuery.size ? null : query.size,
    search: query.search || null,
    rating: query.rating,
    sort: query.sort === defaultFeedbackQuery.sort ? null : query.sort,
  };
}

export function isSameFeedbackQuery(previous: Required<FeedbackQuery>, next: Required<FeedbackQuery>): boolean {
  return previous.page === next.page
    && previous.size === next.size
    && previous.search === next.search
    && previous.rating === next.rating
    && previous.sort === next.sort;
}

function parseNonNegativeInteger(value: string | null): number | null {
  // Require one or more digits from start to end: no sign, decimal point, spaces or exponent.
  if (value === null || !/^\d+$/.test(value)) {
    return null;
  }
  const parsedValue = Number(value);
  return Number.isSafeInteger(parsedValue) ? parsedValue : null;
}

function parseRating(value: string | null): FeedbackRating | null {
  const rating = parseNonNegativeInteger(value);
  return rating !== null && rating >= 1 && rating <= 5 ? rating as FeedbackRating : null;
}

function parseSort(value: string | null): FeedbackSort {
  switch (value) {
    case 'submittedAt,desc':
    case 'submittedAt,asc':
    case 'rating,desc':
    case 'rating,asc':
      return value;
    default:
      return defaultFeedbackQuery.sort;
  }
}

export type FeedbackRouteSelection =
  | { type: 'offering'; id: number | null }
  | { type: 'course'; id: number };

export function parseSelectionFromQueryParams(params: ParamMap): FeedbackRouteSelection {
  // If the URL contains both offeringId and courseId, use offeringId and ignore courseId.
  if (params.has('offeringId')) {
    return { type: 'offering', id: Number(params.get('offeringId')) };
  }
  if (params.has('courseId')) {
    return { type: 'course', id: Number(params.get('courseId')) };
  }
  // Opening /feedback without either ID asks the page to load its default demo offering.
  return { type: 'offering', id: null };
}
