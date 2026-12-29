package com.aytugakin.ttexecuter.engine.comparison;

import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.sample.SampleHighSchool;
import com.aytugakin.ttexecuter.engine.sample.SampleUniversity;
import com.aytugakin.ttexecuter.engine.solver.TimetableAudit;
import com.aytugakin.ttexecuter.engine.solver.TimetableSolver;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * Writes random timetables with their Timefold scores to the file given as argument. The website's own solver is
 * tested against them: run this again after changing a rule here.
 */
public final class ReferenceScores {

    private static final int CASES = 12;
    /** In the first ones lessons may be anywhere at all, in the others only where their own rules allow. */
    private static final int WILD_CASES = 4;

    public static void main(String[] args) throws IOException {
        Files.writeString(Path.of(args[0]), "{\"high-school\":" + cases(SampleHighSchool::create)
                + ",\n\"university\":" + cases(SampleUniversity::create) + "}\n");
    }

    private static String cases(Supplier<Timetable> sample) {
        Random random = new Random(11);
        return IntStream.range(0, CASES).mapToObj(number -> {
            Timetable timetable = sample.get();
            for (Lesson lesson : timetable.getLessons()) {
                boolean wild = number < WILD_CASES;
                lesson.assign(pick(wild ? timetable.getSlots() : lesson.getPossibleStarts(), random),
                        pick(wild ? timetable.getRooms() : lesson.getPossibleRooms(), random));
            }
            return json(timetable);
        }).collect(Collectors.joining(",\n", "[\n", "]"));
    }

    /** Places are [day, period, room], all counted from zero. */
    private static String json(Timetable timetable) {
        String costs = TimetableSolver.scoreByRule(timetable).entrySet().stream().sorted(Map.Entry.comparingByKey())
                .map(e -> "\"%s\":[%d,%d]".formatted(e.getKey(), -e.getValue().hardScore(), -e.getValue().softScore()))
                .collect(Collectors.joining(","));
        String places = timetable.getLessons().stream().map(l -> "[%d,%d,%d]".formatted(l.getDay().ordinal(),
                l.getFirstPeriod(), timetable.getRooms().indexOf(l.getRoom()))).collect(Collectors.joining(","));
        return "{\"violations\":%d,\"costs\":{%s},\"places\":[%s]}"
                .formatted(TimetableAudit.check(timetable).size(), costs, places);
    }

    private static <T> T pick(List<T> values, Random random) {
        return values.get(random.nextInt(values.size()));
    }
}
