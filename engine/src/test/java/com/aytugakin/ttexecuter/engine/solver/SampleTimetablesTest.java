package com.aytugakin.ttexecuter.engine.solver;

import static org.assertj.core.api.Assertions.assertThat;

import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.sample.SampleHighSchool;
import com.aytugakin.ttexecuter.engine.sample.SampleUniversity;
import java.time.Duration;
import java.util.Random;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

class SampleTimetablesTest {

    static Stream<Timetable> samples() {
        return Stream.of(SampleHighSchool.create(), SampleUniversity.create());
    }

    @ParameterizedTest
    @MethodSource("samples")
    void findsValidTimetable(Timetable problem) {
        Timetable solved = TimetableSolver.solveUntilFeasible(problem, Duration.ofSeconds(90));
        assertThat(TimetableAudit.check(solved)).isEmpty();
        assertThat(solved.getScore().isFeasible()).isTrue();
    }

    /** The solver's score and the independent audit must count the same violations on arbitrary timetables. */
    @Test
    void auditAgreesWithSolverOnRandomTimetables() {
        Random random = new Random(7);
        for (int round = 0; round < 50; round++) {
            // The university keeps default weights, so its hard score is exactly the number of violations.
            Timetable timetable = SampleUniversity.create();
            for (Lesson lesson : timetable.getLessons()) {
                lesson.assign(pick(timetable.getSlots(), random), pick(timetable.getRooms(), random));
            }
            long hardScore = TimetableSolver.score(timetable).hardScore();
            assertThat(TimetableAudit.check(timetable)).hasSize((int) -hardScore).isNotEmpty();
        }
    }

    @Test
    void pinnedLessonStaysPut() {
        Timetable problem = SampleUniversity.create();
        Lesson pinned = problem.getLessons().getFirst()
                .assign(problem.getSlots().get(13), problem.getRooms().get(2)).pin();
        Timetable solved = TimetableSolver.solve(problem, Duration.ofSeconds(2));
        Lesson after = solved.getLessons().getFirst();
        assertThat(after.getStart()).isEqualTo(pinned.getStart());
        assertThat(after.getRoom()).isEqualTo(pinned.getRoom());
    }

    /** A person may overrule the rules; the timetable must then say which rule was broken. */
    @Test
    void lessonPinnedAgainstTheRulesIsKeptAndReported() {
        Timetable problem = SampleUniversity.create();
        Lesson pinned = problem.getLessons().getFirst();
        var smallRoom = problem.getRooms().stream().filter(room -> room.capacity() == 30).findFirst().orElseThrow();
        pinned.assign(problem.getSlots().getFirst(), smallRoom).pin();

        Timetable solved = TimetableSolver.solve(problem, Duration.ofSeconds(5));

        assertThat(solved.getLessons().getFirst().getRoom()).isEqualTo(smallRoom);
        assertThat(TimetableAudit.check(solved)).anySatisfy(violation -> {
            assertThat(violation.rule()).isEqualTo(TimetableConstraints.ROOM_CAPACITY);
            assertThat(violation.detail()).contains(pinned.getId());
        });
        assertThat(solved.getScore().isFeasible()).isFalse();
    }

    @Test
    void solvesOnThreadsWithForeignClassLoader() throws Exception {
        try (var executor = java.util.concurrent.Executors.newSingleThreadExecutor()) {
            Timetable solved = executor.submit(() -> {
                Thread.currentThread().setContextClassLoader(ClassLoader.getPlatformClassLoader());
                return TimetableSolver.solveUntilFeasible(SampleUniversity.create(), Duration.ofSeconds(60));
            }).get();
            assertThat(TimetableAudit.check(solved)).isEmpty();
        }
    }

    private static <T> T pick(java.util.List<T> values, Random random) {
        return values.get(random.nextInt(values.size()));
    }
}
