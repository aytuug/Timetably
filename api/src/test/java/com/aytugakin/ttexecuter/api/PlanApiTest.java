package com.aytugakin.ttexecuter.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** The whole application against a real PostgreSQL. Needs Docker. */
@SpringBootTest(properties = "ttexecuter.parallel-solvers=1")
@AutoConfigureMockMvc
@Testcontainers
class PlanApiTest {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:18-alpine");

    private static final String SMALL = """
            {"name": "Küçük Okul",
             "grid": {"days": ["MONDAY"], "periods": [{"start": "09:00", "end": "09:50"}, {"start": "10:00", "end": "10:50"}]},
             "rooms": [{"id": "R1", "name": "Derslik", "capacity": 30, "type": "CLASSROOM"}],
             "teachers": [{"id": "T1", "name": "Işıl İnce"}],
             "groups": [{"id": "9A", "name": "9-A", "size": 20}],
             "sections": [
               {"id": "MAT", "name": "Matematik", "teacherId": "T1", "meetings": [1], "roomType": "CLASSROOM", "groupIds": ["9A"]},
               {"id": "FIZ", "name": "Fizik", "teacherId": "T1", "meetings": [1], "roomType": "CLASSROOM", "groupIds": ["9A"]}]}
            """;

    @Autowired MockMvcTester mvc;
    @Autowired JsonMapper json;
    @Autowired PlanStore store;
    @Autowired PlanSolver solver;

    @Test
    void solvesASampleAndExportsIt() throws Exception {
        String url = created(mvc.post().uri("/api/plans/samples/UNIVERSITY").exchange());
        assertThat(mvc.get().uri(url + "/timetable")).hasStatus(409);

        assertThat(mvc.post().uri(url + "/solve?seconds=6")).hasStatus(202);
        assertThat(mvc.post().uri(url + "/solve")).hasStatus(409);
        assertThat(put(url, SMALL)).hasStatus(409);
        awaitStatus(url, "SOLVED", 30);

        JsonNode timetable = body(mvc.get().uri(url + "/timetable").exchange());
        assertThat(timetable.get("lessons").size()).isEqualTo(126);
        assertThat(timetable.get("valid").asBoolean()).isTrue();
        assertThat(timetable.get("violations").isEmpty()).isTrue();

        MvcTestResult excel = mvc.get().uri(url + "/timetable.xlsx").exchange();
        assertThat(excel).hasStatusOk();
        try (var workbook = new XSSFWorkbook(new ByteArrayInputStream(excel.getResponse().getContentAsByteArray()))) {
            assertThat(workbook.getSheet("Program").getLastRowNum()).isEqualTo(126);
        }
    }

    @Test
    void showsProgressWhileSolvingAndKeepsTheBestWhenStopped() throws Exception {
        String url = created(mvc.post().uri("/api/plans/samples/HIGH_SCHOOL").exchange());
        mvc.post().uri(url + "/solve?seconds=600").exchange();
        await(30, () -> body(mvc.get().uri(url).exchange()).at("/summary/score").isObject());
        assertThat(status(url)).isEqualTo("SOLVING");

        // Only one solver: a second plan waits, and can be stopped before its turn.
        String waiting = created(post(SMALL));
        mvc.post().uri(waiting + "/solve").exchange();
        mvc.post().uri(waiting + "/stop").exchange();
        awaitStatus(waiting, "DRAFT", 5);

        assertThat(mvc.post().uri(url + "/stop")).hasStatus(202);
        awaitStatus(url, "SOLVED", 10);
        assertThat(mvc.get().uri(url + "/timetable")).hasStatusOk();
    }

    @Test
    void deletesAPlanEvenWhileItIsBeingSolved() throws Exception {
        String url = created(post(SMALL));
        mvc.post().uri(url + "/solve?seconds=600").exchange();
        assertThat(mvc.delete().uri(url)).hasStatus(204);
        assertThat(mvc.get().uri(url)).hasStatus(404);
    }

    @Test
    void timetableSurvivesEditsThatLeaveEveryLessonAPlace() throws Exception {
        String url = created(post(SMALL));
        mvc.post().uri(url + "/solve?seconds=1").exchange();
        awaitStatus(url, "SOLVED", 20);

        assertThat(put(url, SMALL.replace("Fizik", "Kimya"))).hasStatusOk();
        assertThat(status(url)).isEqualTo("SOLVED");
        // Too small a room: nothing could be solved with this, but it is a legitimate draft.
        assertThat(put(url, SMALL.replace("\"capacity\": 30", "\"capacity\": 10"))).hasStatusOk();
        assertThat(status(url)).isEqualTo("DRAFT");
        assertThat(mvc.get().uri(url + "/timetable")).hasStatus(409);
    }

    @Test
    void movingALessonShowsWhatItBreaksAndPinsSurviveSolving() throws Exception {
        String url = created(post(SMALL));
        mvc.post().uri(url + "/solve?seconds=1").exchange();
        awaitStatus(url, "SOLVED", 20);

        assertThat(move(url, "MAT#1", 0, "R1", true)).hasStatusOk();
        JsonNode clash = body(move(url, "FIZ#1", 0, "R1", true));
        assertThat(clash.get("valid").asBoolean()).isFalse();
        assertThat(clash.get("violations").size()).isEqualTo(3);
        assertThat(clash.at("/violations/0/lessonIds").size()).isEqualTo(2);
        assertThat(clash.get("costs").size()).isEqualTo(3);

        mvc.post().uri(url + "/solve?seconds=1").exchange();
        awaitStatus(url, "SOLVED", 20);
        assertThat(body(mvc.get().uri(url + "/timetable").exchange()).get("valid").asBoolean()).isFalse();

        assertThat(move(url, "FIZ#1", 0, "R1", false)).hasStatusOk();
        mvc.post().uri(url + "/solve?seconds=1").exchange();
        awaitStatus(url, "SOLVED", 20);
        JsonNode solved = body(mvc.get().uri(url + "/timetable").exchange());
        assertThat(solved.get("valid").asBoolean()).isTrue();
        assertThat(solved.at("/lessons/0/period").asInt()).isEqualTo(0);

        assertThat(move(url, "MAT#1", 0, "R9", true)).hasStatus(400);
        assertThat(move(url, "MAT#9", 0, "R1", true)).hasStatus(400);
    }

    @Test
    void anEmptyPlanCanBeSavedButNotSolved() throws Exception {
        String url = created(post("""
                {"name": "Yeni", "grid": {"days": ["MONDAY"], "periods": [{"start": "09:00", "end": "09:50"}]},
                 "rooms": [], "teachers": [], "sections": []}"""));
        MvcTestResult result = mvc.post().uri(url + "/solve").exchange();
        assertThat(result).hasStatus(422);
        assertThat(body(result).get("code").asString()).isEqualTo("NO_LESSONS");
    }

    @Test
    void listsEveryProblemInTheInput() throws Exception {
        MvcTestResult wrong = post(SMALL.replace("\"teacherId\": \"T1\"", "\"teacherId\": \"T9\"").replace("[\"9A\"]", "[\"9B\"]"));
        assertThat(wrong).hasStatus(400);
        assertThat(body(wrong).get("problems").size()).isEqualTo(4);

        MvcTestResult missing = post(SMALL.replace("\"capacity\": 30", "\"capacity\": 0"));
        assertThat(missing).hasStatus(400);
        assertThat(body(missing).get("problems").get(0).asString()).startsWith("rooms[0].capacity");
    }

    @Test
    void explainsWhyALessonCannotGoAnywhere() throws Exception {
        String url = created(post(SMALL.replace("\"capacity\": 30", "\"capacity\": 10")));
        MvcTestResult result = mvc.post().uri(url + "/solve").exchange();
        assertThat(result).hasStatus(422);
        assertThat(body(result).get("detail").asString()).contains("MAT#1").contains("20 students");
        assertThat(body(result).get("code").asString()).isEqualTo("NO_ROOM");
        assertThat(body(result).get("sectionId").asString()).isEqualTo("MAT");
    }

    @Test
    void acceptsEnrollmentsAndPins() throws Exception {
        ObjectNode input = (ObjectNode) json.readTree(SMALL.replace("[\"9A\"]", "[]"));
        input.remove("groups");
        input.set("enrollments", json.readTree("""
                [{"studentId": "1", "sectionId": "MAT"}, {"studentId": "1", "sectionId": "FIZ"}]"""));
        input.set("pins", json.readTree("""
                [{"lessonId": "MAT#1", "day": "MONDAY", "period": 1, "roomId": "R1"}]"""));
        String url = created(post(input.toString()));
        mvc.post().uri(url + "/solve?seconds=1").exchange();
        awaitStatus(url, "SOLVED", 20);

        JsonNode lessons = body(mvc.get().uri(url + "/timetable").exchange()).get("lessons");
        assertThat(lessons.get(0).get("period").asInt()).isEqualTo(1);
        assertThat(lessons.get(0).get("pinned").asBoolean()).isTrue();
        assertThat(lessons.get(1).get("period").asInt()).isEqualTo(0);
    }

    @Test
    void runsInterruptedByARestartAreMarkedAsFailed() throws Exception {
        String url = created(post(SMALL));
        store.startRun(UUID.fromString(url.substring(url.lastIndexOf('/') + 1)), UUID.randomUUID());
        solver.cleanUpAfterRestart();
        assertThat(status(url)).isEqualTo("FAILED");
    }

    private MvcTestResult post(String body) {
        return mvc.post().uri("/api/plans").contentType(MediaType.APPLICATION_JSON).content(body).exchange();
    }

    private MvcTestResult put(String url, String body) {
        return mvc.put().uri(url).contentType(MediaType.APPLICATION_JSON).content(body).exchange();
    }

    @Test
    void dataTravelsThroughExcel() throws Exception {
        String url = created(post(SMALL));
        byte[] workbook = mvc.get().uri(url + "/data.xlsx").exchange().getResponse().getContentAsByteArray();
        MvcTestResult read = upload(workbook);
        assertThat(read).hasStatusOk();
        created(post(body(read).toString()));

        assertThat(upload(mvc.get().uri("/api/template.xlsx").exchange().getResponse().getContentAsByteArray())).hasStatusOk();
        MvcTestResult wrong = upload(new byte[] {1, 2, 3});
        assertThat(wrong).hasStatus(422);
        assertThat(body(wrong).get("problems").size()).isEqualTo(1);
    }

    private MvcTestResult upload(byte[] workbook) {
        return mvc.post().uri("/api/import").multipart().file("file", workbook).exchange();
    }

    private MvcTestResult move(String url, String lesson, int period, String room, boolean pinned) {
        return mvc.put().uri(url + "/placement").contentType(MediaType.APPLICATION_JSON).content("""
                {"place": {"lessonId": "%s", "day": "MONDAY", "period": %d, "roomId": "%s"}, "pinned": %s}"""
                .formatted(lesson, period, room, pinned)).exchange();
    }

    private static String created(MvcTestResult result) {
        assertThat(result).hasStatus(201);
        return result.getResponse().getHeader("Location");
    }

    private JsonNode body(MvcTestResult result) throws Exception {
        return json.readTree(result.getResponse().getContentAsByteArray());
    }

    private String status(String url) throws Exception {
        return body(mvc.get().uri(url).exchange()).at("/summary/status").asString();
    }

    private void awaitStatus(String url, String status, int seconds) throws Exception {
        await(seconds, () -> status(url).equals(status));
    }

    private interface Condition {
        boolean holds() throws Exception;
    }

    private static void await(int seconds, Condition condition) throws Exception {
        Instant deadline = Instant.now().plus(Duration.ofSeconds(seconds));
        while (!condition.holds()) {
            assertThat(Instant.now()).as("gave up waiting").isBefore(deadline);
            Thread.sleep(100);
        }
    }
}
