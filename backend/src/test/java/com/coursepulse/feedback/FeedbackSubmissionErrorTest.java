package com.coursepulse.feedback;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.TransactionException;
import org.springframework.transaction.TransactionSystemException;

import java.util.stream.Stream;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(FeedbackController.class)
class FeedbackSubmissionErrorTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private FeedbackService feedbackService;

    @ParameterizedTest
    @MethodSource("transactionFailures")
    void submit_transactionFailure_returnsSafeServiceUnavailableResponse(TransactionException failure) throws Exception {
        // Transaction setup and commit failures occur outside the service method itself.
        when(feedbackService.submitFeedback(eq(1L), any(CreateFeedbackRequest.class))).thenThrow(failure);

        mockMvc.perform(post("/api/course-offerings/1/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"rating":4,"comment":"Example feedback."}
                                """))
                .andExpect(status().isServiceUnavailable())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.detail").value(
                        "Something went wrong. Please try again."));
    }

    static Stream<TransactionException> transactionFailures() {
        return Stream.of(
                new CannotCreateTransactionException("Internal connection details"),
                new TransactionSystemException("Internal commit details"));
    }
}
