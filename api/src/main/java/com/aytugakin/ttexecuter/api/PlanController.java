package com.aytugakin.ttexecuter.api;

import com.aytugakin.ttexecuter.api.Plan.Summary;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.sample.SampleHighSchool;
import com.aytugakin.ttexecuter.engine.sample.SampleUniversity;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/plans")
class PlanController {

    private static final String XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    enum Sample { HIGH_SCHOOL, UNIVERSITY }

    record PlanView(Summary summary, PlanInput input) {}

    private final PlanStore store;
    private final PlanSolver solver;

    PlanController(PlanStore store, PlanSolver solver) {
        this.store = store;
        this.solver = solver;
    }

    @GetMapping
    List<Summary> list() {
        return store.list();
    }

    @PostMapping
    ResponseEntity<PlanView> create(@Valid @RequestBody PlanInput input) {
        requireConsistent(input);
        return created(input);
    }

    @PostMapping("/samples/{sample}")
    ResponseEntity<PlanView> createSample(@PathVariable Sample sample) {
        return created(PlanInput.of(switch (sample) {
            case HIGH_SCHOOL -> SampleHighSchool.create();
            case UNIVERSITY -> SampleUniversity.create();
        }));
    }

    private ResponseEntity<PlanView> created(PlanInput input) {
        UUID id = store.create(input);
        return ResponseEntity.created(URI.create("/api/plans/" + id)).body(get(id));
    }

    @GetMapping("/{id}")
    PlanView get(@PathVariable UUID id) {
        Plan plan = find(id);
        return new PlanView(plan.summary(), plan.input());
    }

    @PutMapping("/{id}")
    PlanView replace(@PathVariable UUID id, @Valid @RequestBody PlanInput input) {
        requireConsistent(input);
        find(id);
        if (!store.replaceInput(id, input)) {
            throw error(HttpStatus.CONFLICT, "The plan is being solved; stop it first");
        }
        return get(id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable UUID id) {
        Plan plan = find(id);
        if (plan.runId() != null) {
            solver.stop(plan.runId());
        }
        store.delete(id);
    }

    /** Returns at once. Ask for the plan to see how far it is. */
    @PostMapping("/{id}/solve")
    @ResponseStatus(HttpStatus.ACCEPTED)
    Summary solve(@PathVariable UUID id, @RequestParam(defaultValue = "30") @Min(1) @Max(600) int seconds) {
        Timetable problem;
        try {
            problem = find(id).input().toTimetable();
        } catch (IllegalArgumentException e) {
            throw error(HttpStatus.UNPROCESSABLE_CONTENT, e.getMessage());
        }
        if (!solver.start(id, problem, Duration.ofSeconds(seconds))) {
            throw error(HttpStatus.CONFLICT, "The plan is already being solved");
        }
        return find(id).summary();
    }

    @PostMapping("/{id}/stop")
    @ResponseStatus(HttpStatus.ACCEPTED)
    void stop(@PathVariable UUID id) {
        Plan plan = find(id);
        if (plan.runId() != null) {
            solver.stop(plan.runId());
        }
    }

    @GetMapping("/{id}/timetable")
    TimetableView timetable(@PathVariable UUID id) {
        return TimetableView.of(findSolved(id));
    }

    @GetMapping("/{id}/timetable.xlsx")
    ResponseEntity<byte[]> excel(@PathVariable UUID id) {
        Plan plan = findSolved(id);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, XLSX)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(plan.input().name() + ".xlsx", StandardCharsets.UTF_8).build().toString())
                .body(ExcelExport.of(plan.timetable(), plan.summary().score().hard() == 0));
    }

    private Plan findSolved(UUID id) {
        Plan plan = find(id);
        if (plan.placements() == null) {
            throw error(HttpStatus.CONFLICT, "The plan has no timetable yet");
        }
        return plan;
    }

    private Plan find(UUID id) {
        return store.find(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "There is no plan " + id));
    }

    private static void requireConsistent(PlanInput input) {
        List<String> problems = input.problems();
        if (!problems.isEmpty()) {
            ErrorResponseException error = error(HttpStatus.BAD_REQUEST, "The plan contradicts itself");
            error.getBody().setProperty("problems", problems);
            throw error;
        }
    }

    private static ErrorResponseException error(HttpStatus status, String detail) {
        return new ErrorResponseException(status, ProblemDetail.forStatusAndDetail(status, detail), null);
    }
}
