DELETE FROM course_feedback WHERE course_offering_id IN (940001, 940002);
DELETE FROM course_offering WHERE id IN (940001, 940002);
DELETE FROM course WHERE id = 940001;
