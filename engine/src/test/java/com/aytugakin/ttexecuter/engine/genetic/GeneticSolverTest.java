package com.aytugakin.ttexecuter.engine.genetic;

import static org.assertj.core.api.Assertions.assertThat;

import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.sample.SampleHighSchool;
import com.aytugakin.ttexecuter.engine.sample.SampleUniversity;
import com.aytugakin.ttexecuter.engine.solver.TimetableAudit;
import com.aytugakin.ttexecuter.engine.solver.TimetableSolver;
import java.time.Duration;
import java.util.Random;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

class GeneticSolverTest {

    static Stream<Timetable> samples() {
        return Stream.of(SampleHighSchool.create(), SampleUniversity.create());
    }

    /** The comparison is only fair if both engines optimise exactly the same score. */
    @ParameterizedTest
    @MethodSource("samples")
    void scoresExactlyLikeTimefold(Timetable timetable) {
        Random random = new Random(3);
        // One lesson pinned against the rules: wrong room, across lunch.
        Lesson pinned = timetable.getLessons().getFirst();
        pinned.assign(timetable.getSlots().get(3), timetable.getRooms().getLast()).pin();
        Placements placements = new Placements(timetable);
        for (int round = 0; round < 50; round++) {
            int[] genes = placements.random(random);
            placements.apply(genes);
            assertThat(Placements.toScore(placements.cost(genes))).isEqualTo(TimetableSolver.score(timetable));
        }
    }

    @ParameterizedTest
    @MethodSource("samples")
    void moveReportsTheExactChangeInCost(Timetable timetable) {
        Random random = new Random(5);
        Placements placements = new Placements(timetable);
        int[] genes = placements.random(random);
        long cost = placements.cost(genes);
        for (int round = 0; round < 5_000; round++) {
            int lesson = random.nextInt(placements.lessonCount());
            cost += placements.move(genes, lesson, placements.randomValue(2 * lesson, random),
                    placements.randomValue(2 * lesson + 1, random));
            assertThat(cost).isEqualTo(placements.cost(genes));
        }
    }

    @Test
    void leavesTheProblemUntouchedAndPinnedLessonsInPlace() {
        Timetable problem = SampleUniversity.create();
        Lesson pinned = problem.getLessons().getFirst()
                .assign(problem.getSlots().get(13), problem.getRooms().get(2)).pin();

        Timetable solved = GeneticSolver.memetic().solve(problem, Duration.ofSeconds(1), 0);

        assertThat(solved.getLessons().getFirst().getStart()).isEqualTo(pinned.getStart());
        assertThat(solved.getLessons().getFirst().getRoom()).isEqualTo(pinned.getRoom());
        assertThat(problem.getLessons().getLast().getStart()).isNull();
        assertThat(solved.getScore()).isEqualTo(TimetableSolver.score(solved));
    }

    @Test
    void memeticFindsValidUniversityTimetable() {
        Timetable solved = GeneticSolver.memetic().solve(SampleUniversity.create(), Duration.ofSeconds(15), 0);
        assertThat(TimetableAudit.check(solved)).isEmpty();
    }
}
