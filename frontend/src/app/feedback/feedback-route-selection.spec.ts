import { convertToParamMap } from '@angular/router';
import { defaultFeedbackQuery, feedbackQueryToParams, parseFeedbackQueryParams, parseSelectionFromQueryParams } from './feedback-route-selection';

describe('Feedback route selection', () => {
  it('requests the default offering when neither ID is present', () => {
    expect(parseSelectionFromQueryParams(convertToParamMap({})))
      .toEqual({ type: 'offering', id: null });
  });

  it('reads the selected course ID as a number', () => {
    expect(parseSelectionFromQueryParams(convertToParamMap({ courseId: '2' })))
      .toEqual({ type: 'course', id: 2 });
  });

  it('uses the offering ID even when the URL also contains a different course ID', () => {
    expect(parseSelectionFromQueryParams(convertToParamMap({ courseId: '2', offeringId: '4' })))
      .toEqual({ type: 'offering', id: 4 });
  });
});

describe('Feedback query parameters', () => {
  it('restores all query fields and round-trips search punctuation', () => {
    const query = { page: 2, size: 10, search: 'C++ & 100%_ä', rating: 4, sort: 'rating,asc' } as const;
    expect(parseFeedbackQueryParams(convertToParamMap(feedbackQueryToParams(query)))).toEqual(query);
  });

  it('uses defaults for missing or invalid values and limits search length', () => {
    expect(parseFeedbackQueryParams(convertToParamMap({}))).toEqual(defaultFeedbackQuery);
    expect(parseFeedbackQueryParams(convertToParamMap({
      page: '-1', size: '7', rating: '6', sort: 'toString', search: '  exercises  ',
    }))).toEqual({ ...defaultFeedbackQuery, search: 'exercises' });
    expect(parseFeedbackQueryParams(convertToParamMap({ search: 'a'.repeat(201) })).search).toHaveLength(200);
  });

  it.each(['1.5', '1e2', '', '9007199254740992'])(
    'rejects page %s instead of sending an invalid backend offset', (page) => {
      expect(parseFeedbackQueryParams(convertToParamMap({ page })).page).toBe(0);
    },
  );

  it('removes default parameters when merging a new query into the URL', () => {
    expect(feedbackQueryToParams(defaultFeedbackQuery))
      .toEqual({ page: null, size: null, search: null, rating: null, sort: null });
  });

  it('preserves large page numbers for the backend to validate', () => {
    expect(parseFeedbackQueryParams(convertToParamMap({ size: '20', page: '107374182' })).page)
      .toBe(107374182);
    expect(parseFeedbackQueryParams(convertToParamMap({ size: '20', page: '107374183' })).page)
      .toBe(107374183);
  });
});
