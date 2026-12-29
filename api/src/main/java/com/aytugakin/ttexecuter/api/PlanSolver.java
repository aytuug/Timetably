package com.aytugakin.ttexecuter.api;

import ai.timefold.solver.core.api.solver.SolverConfigOverride;
import ai.timefold.solver.core.api.solver.SolverManager;
import ai.timefold.solver.core.api.solver.SolverStatus;
import com.aytugakin.ttexecuter.api.Plan.Placement;
import com.aytugakin.ttexecuter.api.Plan.Score;
import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** Solves plans in the background and saves the best timetable so far about once a second. */
@Component
class PlanSolver {

    private static final Logger LOG = LoggerFactory.getLogger(PlanSolver.class);
    private static final long SAVE_INTERVAL_NANOS = Duration.ofSeconds(1).toNanos();

    private final SolverManager<Timetable> manager;
    private final PlanStore store;

    PlanSolver(SolverManager<Timetable> manager, PlanStore store) {
        this.manager = manager;
        this.store = store;
    }

    /** Runs live in this process only, so any still marked as running died with the previous one. */
    @EventListener(ApplicationReadyEvent.class)
    void cleanUpAfterRestart() {
        store.endAllRuns("Solving was interrupted because the server stopped");
    }

    /** @return false when the plan is already being solved */
    boolean start(UUID planId, Timetable problem, Duration limit) {
        // Lessons someone put in a forbidden place are scored as such instead of being rejected.
        problem.getLessons().forEach(Lesson::acceptCurrentPlace);
        // A fresh id per run: the manager may hold on to a finished run's id for a moment longer.
        UUID runId = UUID.randomUUID();
        if (!store.startRun(planId, runId)) {
            return false;
        }
        AtomicLong lastSave = new AtomicLong(System.nanoTime() - SAVE_INTERVAL_NANOS);
        try {
            manager.solveBuilder()
                    .withProblemId(runId)
                    .withProblem(problem)
                    .withConfigOverride(new SolverConfigOverride().withTerminationSpentLimit(limit))
                    .withBestSolutionEventConsumer(event -> {
                        long now = System.nanoTime();
                        if (now - lastSave.get() >= SAVE_INTERVAL_NANOS && isComplete(event.solution())) {
                            lastSave.set(now);
                            save(runId, event.solution(), false);
                        }
                    })
                    .withFinalBestSolutionEventConsumer(event -> {
                        if (isComplete(event.solution())) {
                            save(runId, event.solution(), true);
                        } else {
                            store.cancelRun(runId);
                        }
                    })
                    .withExceptionHandler((_, problemWithRun) -> fail(runId, problemWithRun))
                    .run();
        } catch (RuntimeException e) {
            fail(runId, e);
            throw e;
        }
        return true;
    }

    /** Ends the run early; the best timetable found so far is kept. */
    void stop(UUID runId) {
        boolean waiting = manager.getSolverStatus(runId) == SolverStatus.SOLVING_SCHEDULED;
        manager.terminateEarly(runId);
        if (waiting) {
            // It never started, so it will not report a result either.
            store.cancelRun(runId);
        }
    }

    private void save(UUID runId, Timetable timetable, boolean finished) {
        store.saveResult(runId, Placement.of(timetable),
                new Score(timetable.getScore().hardScore(), timetable.getScore().softScore()), finished);
    }

    private void fail(UUID runId, Throwable cause) {
        LOG.error("Solver run {} failed", runId, cause);
        store.failRun(runId, "The solver failed; see the server log");
    }

    private static boolean isComplete(Timetable timetable) {
        return timetable.getScore() != null
                && timetable.getLessons().stream().allMatch(l -> l.getStart() != null && l.getRoom() != null);
    }
}
