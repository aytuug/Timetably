package com.aytugakin.ttexecuter.engine.solver;

import ai.timefold.solver.core.api.domain.solution.ConstraintWeightOverrides;
import ai.timefold.solver.core.api.score.HardSoftScore;
import ai.timefold.solver.core.api.solver.SolutionManager;
import ai.timefold.solver.core.api.solver.SolverFactory;
import ai.timefold.solver.core.api.solver.SolverManager;
import ai.timefold.solver.core.config.constructionheuristic.ConstructionHeuristicPhaseConfig;
import ai.timefold.solver.core.config.heuristic.selector.move.composite.UnionMoveSelectorConfig;
import ai.timefold.solver.core.config.heuristic.selector.move.generic.ChangeMoveSelectorConfig;
import ai.timefold.solver.core.config.heuristic.selector.move.generic.RuinRecreateMoveSelectorConfig;
import ai.timefold.solver.core.config.heuristic.selector.move.generic.SwapMoveSelectorConfig;
import ai.timefold.solver.core.config.localsearch.LocalSearchPhaseConfig;
import ai.timefold.solver.core.config.solver.SolverConfig;
import ai.timefold.solver.core.config.solver.SolverManagerConfig;
import ai.timefold.solver.core.config.solver.termination.TerminationConfig;
import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import java.time.Duration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

public final class TimetableSolver {

    private TimetableSolver() {}

    /** Uses the whole time limit to improve the timetable. The result may still be infeasible: check it. */
    public static Timetable solve(Timetable problem, Duration limit) {
        return solve(problem, limit, 0);
    }

    /** As above; different seeds explore differently, which matters when measuring. */
    public static Timetable solve(Timetable problem, Duration limit, long seed) {
        return solve(problem, new TerminationConfig().withSpentLimit(limit), seed);
    }

    /** Stops at the first valid timetable, or at the time limit. */
    public static Timetable solveUntilFeasible(Timetable problem, Duration limit) {
        return solve(problem, new TerminationConfig().withSpentLimit(limit).withBestScoreFeasible(true), 0);
    }

    /** Solves in the background, several timetables at a time. Every job must be given its own time limit. */
    public static SolverManager<Timetable> manager(int parallelSolvers) {
        return withOurClassLoader(() -> SolverManager.create(config(),
                new SolverManagerConfig().withParallelSolverCount(String.valueOf(parallelSolvers))));
    }

    /** Recalculates the score of a timetable that was built or edited by hand. */
    public static HardSoftScore score(Timetable timetable) {
        timetable.getLessons().forEach(Lesson::acceptCurrentPlace);
        return withOurClassLoader(() -> Scoring.MANAGER.update(timetable));
    }

    /** The score split by rule, leaving out rules that cost nothing: scores once per rule with the others switched off. */
    public static Map<String, HardSoftScore> scoreByRule(Timetable timetable) {
        Map<String, HardSoftScore> scores = new LinkedHashMap<>();
        for (String rule : TimetableConstraints.DEFAULT_WEIGHTS.keySet().stream().sorted().toList()) {
            HardSoftScore override = timetable.getWeights().getConstraintWeight(rule);
            Map<String, HardSoftScore> onlyThis = new HashMap<>();
            TimetableConstraints.DEFAULT_WEIGHTS.keySet().forEach(other -> onlyThis.put(other, HardSoftScore.ZERO));
            onlyThis.put(rule, override != null ? override : TimetableConstraints.DEFAULT_WEIGHTS.get(rule));
            Timetable copy = timetable.copy();
            copy.setWeights(ConstraintWeightOverrides.of(onlyThis));
            HardSoftScore score = score(copy);
            if (!score.equals(HardSoftScore.ZERO)) {
                scores.put(rule, score);
            }
        }
        return scores;
    }

    /** Expensive to create and safe to share, so made once, when first needed. */
    private static final class Scoring {
        static final SolutionManager<Timetable, HardSoftScore> MANAGER =
                SolutionManager.create(SolverFactory.<Timetable>create(config()));
    }

    private static Timetable solve(Timetable problem, TerminationConfig termination, long seed) {
        problem.getLessons().forEach(Lesson::acceptCurrentPlace);
        return withOurClassLoader(() -> SolverFactory
                .<Timetable>create(config().withRandomSeed(seed).withTerminationConfig(termination)).buildSolver().solve(problem));
    }

    /**
     * Timefold looks our classes up through the calling thread's context class loader, which on pool threads
     * may not see them, so ours is put in place while it works.
     */
    private static <T> T withOurClassLoader(Supplier<T> work) {
        Thread thread = Thread.currentThread();
        ClassLoader original = thread.getContextClassLoader();
        thread.setContextClassLoader(TimetableSolver.class.getClassLoader());
        try {
            return work.get();
        } finally {
            thread.setContextClassLoader(original);
        }
    }

    private static SolverConfig config() {
        return new SolverConfig()
                .withSolutionClass(Timetable.class)
                .withEntityClasses(Lesson.class)
                .withConstraintProviderClass(TimetableConstraints.class)
                .withPhases(new ConstructionHeuristicPhaseConfig(), localSearch());
    }

    /**
     * Adds two moves to the usual ones. Swapping only the times lets full weeks be rearranged without
     * disturbing rooms; tearing out some lessons and replacing them escapes dead ends in tight timetables.
     */
    private static LocalSearchPhaseConfig localSearch() {
        LocalSearchPhaseConfig phase = new LocalSearchPhaseConfig();
        phase.setMoveSelectorConfig(new UnionMoveSelectorConfig(List.of(
                new ChangeMoveSelectorConfig(),
                new SwapMoveSelectorConfig(),
                new SwapMoveSelectorConfig().withVariableNameIncludes("start"),
                new RuinRecreateMoveSelectorConfig().withVariableName("start").withFixedProbabilityWeight(0.02))));
        return phase;
    }
}
