package com.aytugakin.ttexecuter.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import com.aytugakin.ttexecuter.api.DataWorkbookReader.InvalidWorkbookException;
import com.aytugakin.ttexecuter.engine.sample.SampleHighSchool;
import com.aytugakin.ttexecuter.engine.sample.SampleUniversity;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.stream.Stream;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

class DataWorkbookTest {

    static Stream<PlanInput> samples() {
        return Stream.of(PlanInput.of(SampleHighSchool.create()), PlanInput.of(SampleUniversity.create()));
    }

    @ParameterizedTest
    @MethodSource("samples")
    void readsBackWhatItWrote(PlanInput input) throws Exception {
        // Names become ids and rule weights are left out, so compare a second trip with the first.
        PlanInput once = read(DataWorkbookWriter.write(input));
        assertThat(read(DataWorkbookWriter.write(once))).isEqualTo(once);
        assertThat(once.problems()).isEmpty();
        assertThat(once.grid()).isEqualTo(input.grid());
        assertThat(once.sections()).extracting(PlanInput.SectionInput::meetings)
                .isEqualTo(input.sections().stream().map(PlanInput.SectionInput::meetings).toList());
        assertThat(once.toTimetable().getLessons()).hasSameSizeAs(input.toTimetable().getLessons());
        assertThat(once.teachers()).allSatisfy(teacher -> assertThat(teacher.unavailable())
                .containsExactlyInAnyOrderElementsOf(input.teachers().stream()
                        .filter(t -> t.name().equals(teacher.name())).findFirst().orElseThrow().unavailable()));
    }

    @Test
    void templateCanBeImportedAsItIs() throws Exception {
        PlanInput input = read(DataWorkbookWriter.template());
        assertThat(input.problems()).isEmpty();
        assertThat(input.toTimetable().getLessons()).hasSize(4);
    }

    @Test
    void toleratesWhatPeopleAndExcelDoToCells() throws Exception {
        PlanInput input = read(edited(workbook -> {
            var periods = workbook.getSheet("Saatler");
            periods.getRow(1).getCell(0).setCellValue(9.0 / 24); // a real Excel time
            periods.getRow(1).getCell(1).setCellValue("9.50");
            var sections = workbook.getSheet("Dersler");
            sections.getRow(1).getCell(1).setCellValue("  ayşe   YILMAZ ");
            sections.getRow(1).getCell(5).setCellValue("9-A Kızlar, 9-A Erkekler");
            sections.getRow(2).getCell(2).setCellValue(2); // a number, not text
            sections.createRow(9).createCell(0).setCellValue("  "); // looks empty
            workbook.getSheet("Öğretmenler").getRow(2).getCell(1).setCellValue("SALI, cuma 7 - 8");
            workbook.getSheet("Mekânlar").getRow(1).getCell(2).setCellFormula("15*2");
            workbook.getCreationHelper().createFormulaEvaluator().evaluateAll();
        }));
        assertThat(input.grid().periods().getFirst()).isEqualTo(new PlanInput.Period(LocalTime.of(9, 0), LocalTime.of(9, 50)));
        assertThat(input.sections().getFirst().teacherId()).isEqualTo("Ayşe Yılmaz");
        assertThat(input.sections().getFirst().groupIds()).hasSize(2);
        assertThat(input.sections().getLast().meetings()).containsExactly(2);
        assertThat(input.teachers().getLast().unavailable()).hasSize(8 + 2);
        assertThat(input.rooms().getFirst().capacity()).isEqualTo(30);
    }

    @Test
    void reportsEveryMistakeWithItsRow() {
        assertThat(problems(edited(workbook -> {
            workbook.getSheet("Öğretmenler").getRow(2).getCell(0).setCellValue("AYŞE YILMAZ");
            workbook.getSheet("Öğretmenler").getRow(1).getCell(1).setCellValue("Pzt 1; Cuma 9");
            workbook.getSheet("Mekânlar").getRow(1).getCell(2).setCellValue("otuz");
            var sections = workbook.getSheet("Dersler");
            sections.getRow(1).getCell(2).setCellValue(2.1);
            sections.getRow(1).getCell(5).setCellValue("9-A Kızlar; 9-C");
            sections.getRow(2).getCell(3).setCellValue("Salon");
        }))).satisfiesExactly(
                p -> assertThat(p).startsWith("Öğretmenler, 2. satır: “Pzt 1” anlaşılmadı"),
                p -> assertThat(p).startsWith("Öğretmenler, 2. satır: “Cuma 9”: ders saatleri 1 ile 8"),
                p -> assertThat(p).isEqualTo("Öğretmenler, 3. satır: “AYŞE YILMAZ” bu sayfada ikinci kez geçiyor."),
                p -> assertThat(p).startsWith("Mekânlar, 2. satır: “Kapasite” pozitif"),
                p -> assertThat(p).startsWith("Dersler, 2. satır: “2,1” anlaşılmadı"),
                p -> assertThat(p).isEqualTo("Dersler, 2. satır: “9-C” Gruplar sayfasında yok."),
                p -> assertThat(p).isEqualTo("Dersler, 3. satır: “Mehmet Demir” Öğretmenler sayfasında yok."),
                p -> assertThat(p).startsWith("Dersler, 3. satır: “Salon” bir mekân türü değil"));
    }

    @Test
    void refusesOtherFiles() {
        assertThat(problems("not a workbook".getBytes())).singleElement().asString().startsWith("Dosya okunamadı");
        assertThat(problems(edited(workbook -> workbook.removeSheetAt(workbook.getSheetIndex("Dersler")))))
                .containsExactly("“Dersler” sayfası yok. Şablondaki sayfa adlarını değiştirme.");
        assertThat(problems(edited(workbook -> workbook.getSheet("Gruplar").getRow(0).getCell(1).setCellValue("x"))))
                .contains("Gruplar: ilk satırda şu sütunlar eksik: Öğrenci sayısı.");
    }

    @Test
    void lessonsMayShareANameUnlessStudentsEnrollInThem() throws Exception {
        Consumer<XSSFWorkbook> sameName = workbook -> workbook.getSheet("Dersler").getRow(2).getCell(0).setCellValue("9-A Matematik");
        assertThat(read(edited(sameName)).sections()).extracting(PlanInput.SectionInput::id)
                .containsExactly("9-A Matematik", "9-A Matematik (2)");
        assertThat(problems(edited(sameName.andThen(workbook -> {
            var row = workbook.getSheet("Öğrenci kayıtları").createRow(1);
            row.createCell(0).setCellValue(101);
            row.createCell(1).setCellValue("9-A Matematik");
        })))).singleElement().asString().contains("birden çok ders");
    }

    @Test
    void enrollmentsSurviveTheTrip() throws Exception {
        PlanInput template = read(DataWorkbookWriter.template());
        PlanInput university = new PlanInput(template.name(), template.grid(), template.rooms(), template.teachers(), List.of(),
                template.sections().stream().map(s -> new PlanInput.SectionInput(s.id(), s.name(), s.teacherId(), s.meetings(),
                        s.roomType(), s.preferredRoomId(), List.of())).toList(),
                List.of(new PlanInput.EnrollmentInput("101", "9-A Matematik"), new PlanInput.EnrollmentInput("102", "9-A Matematik")),
                Map.of(), List.of());
        assertThat(read(DataWorkbookWriter.write(university))).isEqualTo(university);
    }

    private static PlanInput read(byte[] workbook) throws InvalidWorkbookException {
        return DataWorkbookReader.read(new ByteArrayInputStream(workbook));
    }

    private static List<String> problems(byte[] workbook) {
        return catchThrowableOfType(InvalidWorkbookException.class, () -> read(workbook)).problems();
    }

    private static byte[] edited(Consumer<XSSFWorkbook> change) {
        try (var workbook = new XSSFWorkbook(new ByteArrayInputStream(DataWorkbookWriter.template()));
             var out = new ByteArrayOutputStream()) {
            change.accept(workbook);
            workbook.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
