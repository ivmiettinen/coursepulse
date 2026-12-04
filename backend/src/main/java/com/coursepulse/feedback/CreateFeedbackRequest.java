package com.coursepulse.feedback;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CreateFeedbackRequest(
        @NotNull(message = "Rating is required.")
        @Min(value = 1, message = "Rating must be at least {value}.")
        @Max(value = 5, message = "Rating must not exceed {value}.") Integer rating,
        @NotBlank(message = "Comment is required.")
        @Size(max = 2000, message = "Comment must not exceed {max} characters.") String comment
) {
    public CreateFeedbackRequest {
        if (comment != null) {
            comment = comment.strip();
        }
    }
}
