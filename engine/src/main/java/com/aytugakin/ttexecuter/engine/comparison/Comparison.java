package com.aytugakin.ttexecuter.engine.comparison;

import ai.timefold.solver.core.api.score.HardSoftScore;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.genetic.GeneticSolver;
import com.aytugakin.ttexecuter.engine.sample.SampleHighSchool;
import com.aytugakin.ttexecuter.engine.sample.SampleUniversity;
import com.aytugakin.ttexecuter.engine.solver.TimetableAudit;
import com.aytugakin.ttexecuter.engine.solver.TimetableSolver;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * Gives every engine the same problems, time and single thread, over several seeds.
 * Arguments: seconds per run (30), seeds (5), runs at a time (half the processors).
 */
public final class Comparison {

    private interface Engine {
        Timetable solve(Timetable problem, Duration limit, long seed);
    }

    public static void main(String[] args) throws InterruptedException, ExecutionException {
        Duration limit = Duration.ofSeconds(argument(args, 0, 30));
        int seeds = argument(args, 1, 5);
        int parallel = argument(args, 2, Math.max(1, Runtime.getRuntime().availableProcessors() / 2));

        Map<String, Engine> engines = new LinkedHashMap<>();
        engines.put("Klasik GA (v1)", GeneticSolver.classic()::solve);
        engines.put("Memetik GA", GeneticSolver.memetic()::solve);
        engines.put("Memetik, çaprazlamasız", GeneticSolver.memeticWithoutCrossover()::solve);
        engines.put("Timefold", TimetableSolver::solve);
        Map<String, Supplier<Timetable>> problems = new LinkedHashMap<>();
        problems.put("Lise", SampleHighSchool::create);
        problems.put("Üniversite", SampleUniversity::create);

        PrintStream out = new PrintStream(System.out, true, StandardCharsets.UTF_8);
        out.printf("%d sn, %d tohum%n%n", limit.toSeconds(), seeds);
        out.println("| Örnek | Yöntem | Geçerli | Zorunlu/tercih puanı (iyiden kötüye) |");
        out.println("|---|---|---|---|");
        record Row(String problem, String engine, List<Future<HardSoftScore>> runs) {}
        try (var executor = Executors.newFixedThreadPool(parallel)) {
            List<Row> rows = new ArrayList<>();
            problems.forEach((problemName, problem) -> engines.forEach((engineName, engine) -> {
                List<Future<HardSoftScore>> runs = new ArrayList<>();
                for (int i = 0; i < seeds; i++) {
                    long seed = i;
                    runs.add(executor.submit(() -> run(engine, problem.get(), limit, seed)));
                }
                rows.add(new Row(problemName, engineName, runs));
            }));
            for (Row row : rows) {
                List<HardSoftScore> scores = new ArrayList<>();
                for (Future<HardSoftScore> run : row.runs()) {
                    scores.add(run.get());
                }
                scores.sort(Comparator.reverseOrder());
                out.printf("| %s | %s | %d/%d | %s |%n", row.problem(), row.engine(),
                        scores.stream().filter(HardSoftScore::isFeasible).count(), seeds,
                        scores.stream().map(s -> s.hardScore() + "/" + s.softScore())
                                .collect(Collectors.joining(", ")));
            }
        }
    }

    /** Trusts no engine's own score: each result is scored again by one judge, and audited when it claims to be valid. */
    private static HardSoftScore run(Engine engine, Timetable problem, Duration limit, long seed) {
        Timetable solved = engine.solve(problem, limit, seed);
        HardSoftScore claimed = solved.getScore();
        HardSoftScore actual = TimetableSolver.score(solved);
        int violations = TimetableAudit.check(solved).size();
        if (!actual.equals(claimed) || (actual.isFeasible() && violations > 0)) {
            throw new IllegalStateException("Engine claims %s, judge says %s, audit finds %d violations"
                    .formatted(claimed, actual, violations));
        }
        return actual;
    }

    private static int argument(String[] args, int index, int fallback) {
        return args.length > index ? Integer.parseInt(args[index]) : fallback;
    }
}
