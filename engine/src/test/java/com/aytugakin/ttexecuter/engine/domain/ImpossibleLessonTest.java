package com.aytugakin.ttexecuter.engine.domain;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Input that can never be scheduled should be reported immediately, naming the lesson and the reason. */
class ImpossibleLessonTest {

    private static final TimeGrid GRID = new TimeGrid(List.of(DayOfWeek.MONDAY),
            Collections.nCopies(3, new TimeGrid.Period(LocalTime.of(9, 0), LocalTime.of(9, 50))), Set.of());
    private static final Room ROOM = new Room("R", "R", 30, RoomType.CLASSROOM);

    private static void build(Teacher teacher, int duration, int students, RoomType type) {
        Section section = new Section("MATH", "Math", teacher, List.of(duration), type);
        new Timetable("t", GRID, List.of(ROOM),
                List.of(new Lesson("MATH#1", section, duration, List.of(new StudentGroup("G", "G", students)))));
    }

    @Test
    void noRoomIsLargeEnough() {
        assertThatThrownBy(() -> build(new Teacher("T", "Ayşe"), 1, 31, RoomType.CLASSROOM))
                .hasMessageContaining("MATH#1").hasMessageContaining("31 students");
    }

    @Test
    void noRoomOfRequiredType() {
        assertThatThrownBy(() -> build(new Teacher("T", "Ayşe"), 1, 5, RoomType.COMPUTER_LAB))
                .hasMessageContaining("COMPUTER_LAB");
    }

    @Test
    void teacherIsNeverFreeLongEnough() {
        Teacher teacher = new Teacher("T", "Ayşe", Set.of(new Timeslot(DayOfWeek.MONDAY, 1)));
        assertThatThrownBy(() -> build(teacher, 2, 5, RoomType.CLASSROOM)).hasMessageContaining("Ayşe");
    }
}
