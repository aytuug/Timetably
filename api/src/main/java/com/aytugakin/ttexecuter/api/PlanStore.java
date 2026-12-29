package com.aytugakin.ttexecuter.api;

import com.aytugakin.ttexecuter.api.Plan.Placement;
import com.aytugakin.ttexecuter.api.Plan.Score;
import com.aytugakin.ttexecuter.api.Plan.Status;
import com.aytugakin.ttexecuter.api.Plan.Summary;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** Every change is a single conditional statement, so a request and a finishing solver cannot overwrite each other. */
@Repository
class PlanStore {

    private static final String SUMMARY = "id, name, status, hard_score, soft_score, error, created_at, updated_at";

    private final JdbcClient jdbc;
    private final JsonMapper json;

    PlanStore(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    UUID create(PlanInput input) {
        UUID id = UUID.randomUUID();
        jdbc.sql("INSERT INTO plan (id, name, input, status) VALUES (:id, :name, :input::jsonb, 'DRAFT')")
                .param("id", id).param("name", input.name()).param("input", json.writeValueAsString(input)).update();
        return id;
    }

    List<Summary> list() {
        return jdbc.sql("SELECT " + SUMMARY + " FROM plan ORDER BY created_at DESC, id")
                .query((row, _) -> summary(row)).list();
    }

    Optional<Plan> find(UUID id) {
        return jdbc.sql("SELECT " + SUMMARY + ", run_id, input, placements FROM plan WHERE id = :id").param("id", id)
                .query((row, _) -> {
                    String placements = row.getString("placements");
                    return new Plan(summary(row), row.getObject("run_id", UUID.class),
                            json.readValue(row.getString("input"), PlanInput.class),
                            placements == null ? null
                                    : json.readValue(placements, new TypeReference<List<Placement>>() {}));
                }).optional();
    }

    /** Refused while solving, or when the plan is no longer the one {@code seen}. */
    boolean update(Plan seen, PlanInput input, List<Placement> placements, Score score) {
        return jdbc.sql("""
                UPDATE plan SET name = :name, input = :input::jsonb, status = :status, placements = :placements::jsonb,
                       hard_score = :hard, soft_score = :soft, error = NULL, updated_at = clock_timestamp()
                WHERE id = :id AND run_id IS NULL AND updated_at = :seen""")
                .param("id", seen.summary().id()).param("name", input.name())
                .param("seen", seen.summary().updatedAt().atOffset(ZoneOffset.UTC))
                .param("input", json.writeValueAsString(input))
                .param("status", placements == null ? "DRAFT" : "SOLVED")
                .param("placements", placements == null ? null : json.writeValueAsString(placements), Types.VARCHAR)
                .param("hard", score == null ? null : score.hard(), Types.BIGINT)
                .param("soft", score == null ? null : score.soft(), Types.BIGINT)
                .update() == 1;
    }

    void delete(UUID id) {
        jdbc.sql("DELETE FROM plan WHERE id = :id").param("id", id).update();
    }

    /** Refused when a run is already under way. The current timetable stays until the run finds a better one. */
    boolean startRun(UUID id, UUID runId) {
        return jdbc.sql("""
                UPDATE plan SET status = 'SOLVING', run_id = :run, error = NULL, updated_at = now()
                WHERE id = :id AND run_id IS NULL""")
                .param("id", id).param("run", runId).update() == 1;
    }

    void saveResult(UUID runId, List<Placement> placements, Score score, boolean finished) {
        jdbc.sql("""
                UPDATE plan SET placements = :placements::jsonb, hard_score = :hard, soft_score = :soft,
                       status = CASE WHEN :finished THEN 'SOLVED' ELSE status END,
                       run_id = CASE WHEN :finished THEN NULL ELSE run_id END, updated_at = now()
                WHERE run_id = :run""")
                .param("run", runId).param("placements", json.writeValueAsString(placements))
                .param("hard", score.hard()).param("soft", score.soft()).param("finished", finished).update();
    }

    /** Ends a run that will bring no result. */
    void cancelRun(UUID runId) {
        jdbc.sql("""
                UPDATE plan SET status = CASE WHEN placements IS NULL THEN 'DRAFT' ELSE 'SOLVED' END, run_id = NULL,
                       updated_at = now()
                WHERE run_id = :run""").param("run", runId).update();
    }

    void failRun(UUID runId, String error) {
        jdbc.sql("UPDATE plan SET status = 'FAILED', run_id = NULL, error = :error, updated_at = now() WHERE run_id = :run")
                .param("run", runId).param("error", error).update();
    }

    void endAllRuns(String error) {
        jdbc.sql("UPDATE plan SET status = 'FAILED', run_id = NULL, error = :error, updated_at = now() WHERE run_id IS NOT NULL")
                .param("error", error).update();
    }

    private static Summary summary(ResultSet row) throws SQLException {
        Long hard = row.getObject("hard_score", Long.class);
        return new Summary(row.getObject("id", UUID.class), row.getString("name"), Status.valueOf(row.getString("status")),
                hard == null ? null : new Score(hard, row.getLong("soft_score")), row.getString("error"),
                row.getObject("created_at", OffsetDateTime.class).toInstant(),
                row.getObject("updated_at", OffsetDateTime.class).toInstant());
    }
}
