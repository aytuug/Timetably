package com.aytugakin.ttexecuter.api;

import static com.aytugakin.ttexecuter.api.DataSheets.*;

import com.aytugakin.ttexecuter.api.PlanInput.*;
import com.aytugakin.ttexecuter.engine.domain.RoomType;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.DataValidationConstraint;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.util.CellRangeAddressList;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/** Writes a plan's data as a workbook that people can edit and {@link DataWorkbookReader} reads back. */
final class DataWorkbookWriter {

    private static final int LAST_LIST_ROW = 5000;

    private static final List<String> HELP = List.of(
            "Nasıl doldurulur?",
            "Örnek satırları silip kendi verilerini yaz. Sayfa ve sütun adlarını değiştirme.",
            "",
            "Genel: Planın adı ve ders yapılan günler (virgülle ayır).",
            "Saatler: Her ders saati bir satır. Öğle arası gibi uzun bir aradan önceki satıra Evet yaz.",
            "Öğretmenler: Gelemediği saatleri gün ve ders saati sırasıyla yaz. Örnek: Pazartesi 1-4; Cuma 7; Salı",
            "     (Pazartesi ilk dört ders, cuma yedinci ders ve salı bütün gün gelemiyor.)",
            "Mekânlar: Türü listeden seç.",
            "Gruplar: Bütün derslere birlikte giren öğrenciler. Sınıf bazı derslerde bölünüyorsa her yarıyı ayrı yaz.",
            "Dersler: Haftalık saatler 2+2+1 ise ders iki kez ikişer, bir kez bir saat yapılır.",
            "     Öğretmen, mekân ve grup adları kendi sayfalarındakilerle aynı olmalı. Birden çok grubu ; ile ayır.",
            "Öğrenci kayıtları: Yalnızca öğrencilerin tek tek ders seçtiği üniversiteler içindir. Her öğrencinin her dersi",
            "     bir satırdır. Bunu doldurursan Gruplar sayfasını ve sütununu boş bırak.",
            "",
            "Kuralların önemi ve sabitlenen dersler bu dosyada yer almaz.");

    private final XSSFWorkbook workbook = new XSSFWorkbook();
    private final CellStyle header = workbook.createCellStyle();
    private final CellStyle text = workbook.createCellStyle();
    private final PlanInput input;

    private DataWorkbookWriter(PlanInput input) {
        this.input = input;
        Font bold = workbook.createFont();
        bold.setBold(true);
        header.setFont(bold);
        header.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
        header.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        // Otherwise Excel would turn things like 2-1 into a date.
        text.setDataFormat(workbook.createDataFormat().getFormat("@"));
    }

    static byte[] write(PlanInput input) {
        DataWorkbookWriter writer = new DataWorkbookWriter(input);
        try (writer.workbook; var out = new ByteArrayOutputStream()) {
            writer.fill();
            writer.workbook.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** A small filled-in example, which explains the format better than empty columns. */
    static byte[] template() {
        List<Period> periods = IntStream.of(9, 10, 11, 12, 14, 15, 16, 17)
                .mapToObj(hour -> new Period(LocalTime.of(hour, 0), LocalTime.of(hour, 50))).toList();
        return write(new PlanInput("Örnek Okul",
                new Grid(List.of(DayOfWeek.MONDAY, DayOfWeek.TUESDAY, DayOfWeek.WEDNESDAY, DayOfWeek.THURSDAY,
                        DayOfWeek.FRIDAY), periods, Set.of(3)),
                List.of(new RoomInput("r1", "9-A Dersliği", 30, RoomType.CLASSROOM),
                        new RoomInput("r2", "Spor Salonu", 60, RoomType.SPORTS_HALL)),
                List.of(new TeacherInput("t1", "Ayşe Yılmaz", List.of(new Slot(DayOfWeek.MONDAY, 0),
                                new Slot(DayOfWeek.MONDAY, 1), new Slot(DayOfWeek.FRIDAY, 6))),
                        new TeacherInput("t2", "Mehmet Demir", List.of())),
                List.of(new GroupInput("g1", "9-A Kızlar", 14), new GroupInput("g2", "9-A Erkekler", 15)),
                List.of(new SectionInput("s1", "9-A Matematik", "t1", List.of(2, 2, 1), RoomType.CLASSROOM, "r1",
                                List.of("g1", "g2")),
                        new SectionInput("s2", "9-A Beden Eğitimi", "t2", List.of(2), RoomType.SPORTS_HALL, null,
                                List.of("g1", "g2"))),
                List.of(), Map.of(), List.of()));
    }

    private void fill() {
        Sheet help = workbook.createSheet("Açıklama");
        help.setColumnWidth(0, 110 * 256);
        for (int i = 0; i < HELP.size(); i++) {
            put(help.createRow(i), 0, HELP.get(i), i == 0 ? header : null);
        }

        Sheet general = workbook.createSheet(GENERAL);
        general.setColumnWidth(0, 20 * 256);
        general.setColumnWidth(1, 60 * 256);
        Row name = general.createRow(0);
        put(name, 0, PLAN_NAME, header);
        put(name, 1, input.name(), text);
        Row days = general.createRow(1);
        put(days, 0, DAYS, header);
        put(days, 1, input.grid().days().stream().map(DataSheets::dayName).collect(Collectors.joining(", ")), text);

        List<List<Object>> periods = new ArrayList<>();
        for (int i = 0; i < input.grid().periods().size(); i++) {
            Period period = input.grid().periods().get(i);
            periods.add(List.of(period.start().toString(), period.end().toString(),
                    input.grid().breakAfter().contains(i) ? YES : ""));
        }
        choices(table(PERIODS, periods, 14, 14, 24), 2, YES);

        table(TEACHERS, input.teachers().stream()
                .map(t -> List.<Object>of(t.name(), unavailable(t.unavailable()))).toList(), 32, 60);

        String[] types = Arrays.stream(RoomType.values()).map(ROOM_TYPES::get).toArray(String[]::new);
        choices(table(ROOMS, input.rooms().stream()
                .map(r -> List.<Object>of(r.name(), ROOM_TYPES.get(r.type()), r.capacity())).toList(), 32, 26, 12), 1, types);

        table(GROUPS, input.groups().stream().map(g -> List.<Object>of(g.name(), g.size())).toList(), 32, 16);

        Map<String, String> teachers = input.teachers().stream().collect(Collectors.toMap(TeacherInput::id, TeacherInput::name));
        Map<String, String> rooms = input.rooms().stream().collect(Collectors.toMap(RoomInput::id, RoomInput::name));
        Map<String, String> groups = input.groups().stream().collect(Collectors.toMap(GroupInput::id, GroupInput::name));
        Sheet sections = table(SECTIONS, input.sections().stream().map(s -> List.<Object>of(s.name(),
                teachers.get(s.teacherId()),
                s.meetings().stream().map(String::valueOf).collect(Collectors.joining("+")),
                ROOM_TYPES.get(s.roomType()),
                s.preferredRoomId() == null ? "" : rooms.get(s.preferredRoomId()),
                s.groupIds().stream().map(groups::get).collect(Collectors.joining("; ")))).toList(), 32, 28, 18, 26, 26, 50);
        namesFrom(sections, 1, TEACHERS);
        choices(sections, 3, types);
        namesFrom(sections, 4, ROOMS);

        Map<String, String> sectionNames = input.sections().stream()
                .collect(Collectors.toMap(SectionInput::id, SectionInput::name));
        Sheet enrollments = table(ENROLLMENTS, input.enrollments().stream()
                .map(e -> List.<Object>of(e.studentId(), sectionNames.get(e.sectionId()))).toList(), 20, 32);
        namesFrom(enrollments, 1, SECTIONS);
        workbook.setActiveSheet(0);
    }

    private Sheet table(String name, List<List<Object>> rows, int... widths) {
        Sheet sheet = workbook.createSheet(name);
        Row head = sheet.createRow(0);
        for (int i = 0; i < widths.length; i++) {
            sheet.setColumnWidth(i, widths[i] * 256);
            sheet.setDefaultColumnStyle(i, text);
            put(head, i, COLUMNS.get(name).get(i), header);
        }
        sheet.createFreezePane(0, 1);
        for (int r = 0; r < rows.size(); r++) {
            Row row = sheet.createRow(r + 1);
            for (int c = 0; c < widths.length; c++) {
                put(row, c, rows.get(r).get(c), text);
            }
        }
        return sheet;
    }

    private static void put(Row row, int column, Object value, CellStyle style) {
        var cell = row.createCell(column);
        if (value instanceof Number number) {
            cell.setCellValue(number.doubleValue());
        } else {
            cell.setCellValue(value.toString());
            cell.setCellStyle(style);
        }
    }

    private static void choices(Sheet sheet, int column, String... values) {
        restrict(sheet, column, sheet.getDataValidationHelper().createExplicitListConstraint(values));
    }

    private static void namesFrom(Sheet sheet, int column, String source) {
        restrict(sheet, column, sheet.getDataValidationHelper()
                .createFormulaListConstraint("'" + source + "'!$A$2:$A$" + LAST_LIST_ROW));
    }

    private static void restrict(Sheet sheet, int column, DataValidationConstraint allowed) {
        var validation = sheet.getDataValidationHelper()
                .createValidation(allowed, new CellRangeAddressList(1, LAST_LIST_ROW, column, column));
        validation.setShowErrorBox(true);
        validation.createErrorBox("Listede yok", "Listeden bir değer seç.");
        sheet.addValidationData(validation);
    }

    /** "Pazartesi 1-4; Cuma 7; Salı", counting periods from one; a day on its own is the whole day. */
    private String unavailable(List<Slot> slots) {
        int periods = input.grid().periods().size();
        List<String> parts = new ArrayList<>();
        for (DayOfWeek day : input.grid().days()) {
            Set<Integer> away = slots.stream().filter(s -> s.day() == day && s.period() < periods)
                    .map(Slot::period).collect(Collectors.toSet());
            if (away.size() == periods) {
                parts.add(dayName(day));
                continue;
            }
            for (int from = 0; from < periods; from++) {
                if (!away.contains(from)) {
                    continue;
                }
                int to = from;
                while (away.contains(to + 1)) {
                    to++;
                }
                parts.add(dayName(day) + " " + (from + 1) + (to > from ? "-" + (to + 1) : ""));
                from = to;
            }
        }
        return String.join("; ", parts);
    }
}
