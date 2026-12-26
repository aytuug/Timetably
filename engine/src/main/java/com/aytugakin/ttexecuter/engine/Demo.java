package com.aytugakin.ttexecuter.engine;

import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.StudentGroup;
import com.aytugakin.ttexecuter.engine.domain.TimeGrid;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.sample.SampleHighSchool;
import com.aytugakin.ttexecuter.engine.sample.SampleUniversity;
import com.aytugakin.ttexecuter.engine.solver.TimetableAudit;
import com.aytugakin.ttexecuter.engine.solver.TimetableSolver;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.stream.Collectors;

/** Solves both sample institutions and prints one group's week from each. */
public final class Demo {

    private static final PrintStream OUT = new PrintStream(System.out, true, StandardCharsets.UTF_8);

    public static void main(String[] args) {
        Duration limit = Duration.ofSeconds(args.length > 0 ? Long.parseLong(args[0]) : 30);
        List.of(SampleHighSchool.create(), SampleUniversity.create()).parallelStream()
                .map(problem -> TimetableSolver.solve(problem, limit))
                .toList()
                .forEach(Demo::print);
    }

    private static void print(Timetable timetable) {
        var violations = TimetableAudit.check(timetable);
        long groups = timetable.getLessons().stream().flatMap(l -> l.getGroups().stream()).distinct().count();
        OUT.printf("%n=== %s: %d ders, %d grup, %d mekân | skor %s | kural ihlali: %d%n", timetable.getName(),
                timetable.getLessons().size(), groups, timetable.getRooms().size(), timetable.getScore(), violations.size());
        violations.stream().limit(10).forEach(v -> OUT.println("  ! " + v.rule() + ": " + v.detail()));

        StudentGroup group = timetable.getLessons().getFirst().getGroups().getFirst();
        OUT.println(group.name() + " (" + group.size() + " öğrenci)");
        TimeGrid grid = timetable.getGrid();
        for (var day : grid.days()) {
            OUT.println("  " + day + ": " + timetable.getLessons().stream()
                    .filter(l -> l.getDay() == day && l.getGroups().contains(group))
                    .sorted(java.util.Comparator.comparingInt(Lesson::getFirstPeriod))
                    .map(l -> grid.periods().get(l.getFirstPeriod()).start() + "-"
                            + grid.periods().get(l.getEndPeriod() - 1).end() + " "
                            + l.getSection().name() + " [" + l.getRoom().id() + "]")
                    .collect(Collectors.joining(", ")));
        }
    }
}
