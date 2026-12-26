package com.aytugakin.ttexecuter.engine.input;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.aytugakin.ttexecuter.engine.domain.*;
import java.util.List;
import org.junit.jupiter.api.Test;

class LessonFactoryTest {

    private static final Teacher TEACHER = new Teacher("T", "T");
    private static final Section MATH = new Section("MATH", "Math", TEACHER, List.of(2, 1), RoomType.CLASSROOM);
    private static final Section ART = new Section("ART", "Art", TEACHER, List.of(2), RoomType.ART_ROOM);

    /** v1 used int[] as a hash key, so every student became a separate group. */
    @Test
    void studentsWithTheSameSectionsShareOneGroup() {
        List<Lesson> lessons = LessonFactory.fromEnrollments(List.of(MATH, ART), List.of(
                new Enrollment("ali", "MATH"), new Enrollment("ali", "ART"),
                new Enrollment("ayse", "ART"), new Enrollment("ayse", "MATH"),
                new Enrollment("can", "MATH")));

        Lesson math = lessons.getFirst();
        Lesson art = lessons.getLast();
        assertThat(math.getGroups()).extracting(StudentGroup::size).containsExactlyInAnyOrder(2, 1);
        assertThat(math.getStudentCount()).isEqualTo(3);
        assertThat(art.getGroups()).singleElement().isIn(math.getGroups());
    }

    @Test
    void duplicateEnrollmentCountsOnce() {
        List<Lesson> lessons = LessonFactory.fromEnrollments(List.of(ART),
                List.of(new Enrollment("ali", "ART"), new Enrollment("ali", "ART")));
        assertThat(lessons.getFirst().getStudentCount()).isEqualTo(1);
    }

    @Test
    void createsOneLessonPerMeeting() {
        assertThat(LessonFactory.fromEnrollments(List.of(MATH), List.of()))
                .extracting(Lesson::getId, Lesson::getDuration)
                .containsExactly(org.assertj.core.groups.Tuple.tuple("MATH#1", 2),
                        org.assertj.core.groups.Tuple.tuple("MATH#2", 1));
    }

    @Test
    void rejectsUnknownSection() {
        assertThatThrownBy(() -> LessonFactory.fromEnrollments(List.of(ART), List.of(new Enrollment("ali", "NOPE"))))
                .hasMessageContaining("NOPE");
    }
}
