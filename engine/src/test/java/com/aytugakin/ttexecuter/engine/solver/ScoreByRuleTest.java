package com.aytugakin.ttexecuter.engine.solver;

import static org.assertj.core.api.Assertions.assertThat;

import ai.timefold.solver.core.api.score.HardSoftScore;
import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.sample.SampleHighSchool;
import java.util.Random;
import org.junit.jupiter.api.Test;

class ScoreByRuleTest {

    /** The high school replaces a weight, which the parts must respect as well. */
    @Test
    void partsAddUpToTheWhole() {
        Timetable timetable = SampleHighSchool.create();
        Random random = new Random(1);
        for (Lesson lesson : timetable.getLessons()) {
            lesson.assign(timetable.getSlots().get(random.nextInt(40)), timetable.getRooms().get(random.nextInt(12)));
        }
        var parts = TimetableSolver.scoreByRule(timetable);
        assertThat(parts.values().stream().reduce(HardSoftScore.ZERO, HardSoftScore::add))
                .isEqualTo(TimetableSolver.score(timetable));
        assertThat(parts.get(TimetableConstraints.GROUP_GAPS).hardScore()).isNegative();
    }
}
