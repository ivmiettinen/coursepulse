package com.coursepulse.feedback;

import com.coursepulse.PostgresTestConfiguration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestConstructor;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresTestConfiguration.class)
@TestConstructor(autowireMode = TestConstructor.AutowireMode.ALL)
@Sql("/sql/feedback-submission-data.sql")
@Sql(scripts = "/sql/feedback-submission-cleanup.sql", executionPhase = Sql.ExecutionPhase.AFTER_TEST_METHOD)
class FeedbackSubmissionApiIntegrationTest {

    private final MockMvc mockMvc;
    private final FeedbackRepository feedbackRepository;
    private final JdbcTemplate jdbc;

    FeedbackSubmissionApiIntegrationTest(MockMvc mockMvc, FeedbackRepository feedbackRepository, JdbcTemplate jdbc) {
        this.mockMvc = mockMvc;
        this.feedbackRepository = feedbackRepository;
        this.jdbc = jdbc;
    }

    @Test
    void submit_validFeedback_commitsAndUpdatesSummaryAndFilteredList() throws Exception {
        Instant before = Instant.now();

        mockMvc.perform(post("/api/course-offerings/940001/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(5, "  Useful exercises.  ")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isNumber())
                .andExpect(jsonPath("$.rating").value(5))
                .andExpect(jsonPath("$.comment").value("Useful exercises."))
                .andExpect(jsonPath("$.submittedAt").isString());

        Feedback saved = feedbackRepository.findAll(FeedbackSpecifications.hasCourseOfferingId(940001L)).getFirst();
        assertThat(saved.getSubmittedAt()).isBetween(before.minusMillis(1), Instant.now().plusMillis(1));
        assertThat(saved.getCreatedAt()).isNotNull();
        assertThat(saved.getUpdatedAt()).isEqualTo(saved.getCreatedAt());
        mockMvc.perform(get("/api/course-offerings/940001/feedback-summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalFeedback").value(1))
                .andExpect(jsonPath("$.averageRating").value(5.0))
                .andExpect(jsonPath("$.ratingDistribution[4].count").value(1));
        mockMvc.perform(get("/api/course-offerings/940001/feedback")
                        .param("search", "exercises").param("rating", "5")
                        .param("sort", "submittedAt,desc").param("page", "0").param("size", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(saved.getId()));
        mockMvc.perform(get("/api/course-offerings/940001/feedback").param("rating", "1"))
                .andExpect(jsonPath("$.totalElements").value(0));
        mockMvc.perform(get("/api/course-offerings/940002/feedback-summary"))
                .andExpect(jsonPath("$.totalFeedback").value(0));
    }

    @ParameterizedTest
    @MethodSource("invalidBodies")
    void submit_invalidInput_returnsBadRequestWithoutSaving(String requestBody) throws Exception {
        mockMvc.perform(post("/api/course-offerings/940001/feedback")
                        .contentType(MediaType.APPLICATION_JSON).content(requestBody))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
        assertThat(feedbackCount()).isZero();
    }

    static Stream<String> invalidBodies() {
        String valid = body(4, "Useful examples.");
        return Stream.of(
                valid.replace("\"rating\":4", "\"rating\":null"),
                valid.replace("\"rating\":4,", ""),
                valid.replace("\"rating\":4", "\"rating\":0"),
                valid.replace("\"rating\":4", "\"rating\":6"),
                valid.replace("\"rating\":4", "\"rating\":4.5"),
                valid.replace("\"rating\":4", "\"rating\":\"invalid\""),
                valid.replace("\"Useful examples.\"", "null"),
                valid.replace("Useful examples.", "   "),
                valid.replace("Useful examples.", "x".repeat(2001)),
                "{\"rating\":4}",
                "{", "null");
    }

    @Test
    void submit_commentAtMaximumLength_isAccepted() throws Exception {
        mockMvc.perform(post("/api/course-offerings/940001/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(1, "x".repeat(2000))))
                .andExpect(status().isCreated());
    }

    @Test
    void submit_missingOffering_returnsNotFoundWithoutSaving() throws Exception {
        mockMvc.perform(post("/api/course-offerings/{id}/feedback", Long.MAX_VALUE)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(4, "Example feedback.")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Course offering " + Long.MAX_VALUE + " was not found."));
        assertThat(feedbackCount()).isZero();
    }

    private long feedbackCount() {
        return jdbc.queryForObject(
                "SELECT count(*) FROM course_feedback WHERE course_offering_id IN (940001, 940002)", Long.class);
    }

    private static String body(int rating, String comment) {
        return """
                {"rating":%d,"comment":"%s"}
                """.formatted(rating, comment);
    }
}
