package com.aytugakin.ttexecuter.engine.solver;

import static java.time.DayOfWeek.MONDAY;
import static java.time.DayOfWeek.TUESDAY;

import ai.timefold.solver.core.api.score.stream.test.ConstraintVerifier;
import com.aytugakin.ttexecuter.engine.domain.*;
import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class TimetableConstraintsTest {

    private static final Room R1 = new Room("R1", "R1", 30, RoomType.CLASSROOM);
    private static final Room R2 = new Room("R2", "R2", 30, RoomType.CLASSROOM);
    private static final Room LAB = new Room("LAB", "LAB", 30, RoomType.COMPUTER_LAB);
    private static final Teacher T1 = new Teacher("T1", "T1", Set.of(new Timeslot(TUESDAY, 1)));
    private static final Teacher T2 = new Teacher("T2", "T2");
    private static final StudentGroup A = new StudentGroup("A", "A", 20);
    private static final StudentGroup B = new StudentGroup("B", "B", 5);
    private static final StudentGroup C = new StudentGroup("C", "C", 10);
    /** Six periods, lunch after the third. */
    private static final TimeGrid GRID = new TimeGrid(List.of(MONDAY, TUESDAY),
            Collections.nCopies(6, new TimeGrid.Period(LocalTime.of(9, 0), LocalTime.of(9, 50))), Set.of(2));

    private final ConstraintVerifier<TimetableConstraints, Timetable> verifier =
            ConstraintVerifier.build(new TimetableConstraints(), Timetable.class, Lesson.class);

    private static Lesson lesson(String id, Teacher teacher, DayOfWeek day, int period, int duration, Room room,
                                 StudentGroup... groups) {
        Section section = new Section(id, id, teacher, List.of(duration), RoomType.CLASSROOM);
        return new Lesson(id, section, duration, List.of(groups)).assign(new Timeslot(day, period), room);
    }

    @Test
    void blockMayNotCrossLunchOrEndOfDay() {
        verifier.verifyThat(TimetableConstraints::blockFitsDay)
                .given(GRID,
                        lesson("before lunch", T1, MONDAY, 1, 2, R1),
                        lesson("after lunch", T1, MONDAY, 3, 3, R1),
                        lesson("across lunch", T1, MONDAY, 2, 2, R1),
                        lesson("past the end", T1, MONDAY, 5, 2, R1))
                .penalizesBy(2);
    }

    /** v1 compared slot ids, so 9-11 and 10-12 did not clash. */
    @Test
    void partiallyOverlappingBlocksClash() {
        verifier.verifyThat(TimetableConstraints::roomConflict)
                .given(lesson("a", T1, MONDAY, 0, 2, R1), lesson("b", T2, MONDAY, 1, 2, R1)).penalizesBy(1);
        verifier.verifyThat(TimetableConstraints::teacherConflict)
                .given(lesson("a", T1, MONDAY, 0, 2, R1), lesson("b", T1, MONDAY, 1, 2, R2)).penalizesBy(1);
    }

    @Test
    void backToBackOrOtherDayDoesNotClash() {
        verifier.verifyThat(TimetableConstraints::roomConflict)
                .given(lesson("a", T1, MONDAY, 0, 2, R1), lesson("b", T2, MONDAY, 2, 1, R1),
                        lesson("c", T2, TUESDAY, 0, 2, R1)).hasNoImpact();
    }

    /** v1 did not check students at all. */
    @Test
    void studentsCannotAttendTwoLessonsAtOnce() {
        verifier.verifyThat(TimetableConstraints::groupConflict)
                .given(lesson("a", T1, MONDAY, 0, 2, R1, A, B), lesson("b", T2, MONDAY, 1, 1, R2, B, A)).penalizesBy(1);
        verifier.verifyThat(TimetableConstraints::groupConflict)
                .given(lesson("a", T1, MONDAY, 0, 2, R1, A), lesson("b", T2, MONDAY, 0, 2, R2, B)).hasNoImpact();
    }

    @Test
    void teacherUnavailabilityCoversTheWholeBlock() {
        verifier.verifyThat(TimetableConstraints::teacherUnavailable)
                .given(lesson("a", T1, TUESDAY, 0, 2, R1), lesson("b", T1, MONDAY, 0, 2, R1)).penalizesBy(1);
    }

    @Test
    void roomMustBeLargeEnoughAndOfTheRightType() {
        verifier.verifyThat(TimetableConstraints::roomCapacity)
                .given(lesson("fits exactly", T1, MONDAY, 0, 1, R1, A, C),
                        lesson("too many", T1, MONDAY, 1, 1, R1, A, B, C)).penalizesBy(1);
        verifier.verifyThat(TimetableConstraints::roomType)
                .given(lesson("a", T1, MONDAY, 0, 1, LAB), lesson("b", T1, MONDAY, 1, 1, R1)).penalizesBy(1);
    }

    @Test
    void gapsAreWeightedByStudents() {
        // Periods 0, 3 and 4 are taught: 1 and 2 are idle for 20 students.
        verifier.verifyThat(TimetableConstraints::groupGaps)
                .given(lesson("a", T1, MONDAY, 0, 1, R1, A), lesson("b", T1, MONDAY, 3, 2, R1, A),
                        lesson("c", T1, TUESDAY, 5, 1, R1, A)).penalizesBy(40);
        verifier.verifyThat(TimetableConstraints::teacherGaps)
                .given(lesson("a", T1, MONDAY, 0, 1, R1), lesson("b", T1, MONDAY, 3, 2, R1)).penalizesBy(2);
    }

    @Test
    void meetingsOfOneSectionPreferDifferentDays() {
        verifier.verifyThat(TimetableConstraints::sameSectionSameDay)
                .given(new Lesson("a1", section(null), 1, List.of()).assign(new Timeslot(MONDAY, 0), R1),
                        new Lesson("a2", section(null), 1, List.of()).assign(new Timeslot(MONDAY, 4), R1),
                        new Lesson("a3", section(null), 1, List.of()).assign(new Timeslot(TUESDAY, 4), R1))
                .penalizesBy(1);
    }

    @Test
    void homeRoomIsPreferred() {
        verifier.verifyThat(TimetableConstraints::preferredRoom)
                .given(new Lesson("a1", section(R1), 1, List.of()).assign(new Timeslot(MONDAY, 0), R1),
                        new Lesson("a2", section(R1), 1, List.of()).assign(new Timeslot(MONDAY, 1), R2),
                        new Lesson("a3", section(null), 1, List.of()).assign(new Timeslot(MONDAY, 2), R2))
                .penalizesBy(1);
    }

    private static Section section(Room preferred) {
        return new Section("S", "S", T2, List.of(1), RoomType.CLASSROOM, preferred);
    }
}
