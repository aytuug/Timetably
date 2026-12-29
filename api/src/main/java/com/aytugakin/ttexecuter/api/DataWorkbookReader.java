package com.aytugakin.ttexecuter.api;

import static com.aytugakin.ttexecuter.api.DataSheets.*;

import com.aytugakin.ttexecuter.api.PlanInput.*;
import com.aytugakin.ttexecuter.engine.domain.RoomType;
import java.io.IOException;
import java.io.InputStream;
import java.time.DayOfWeek;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.poi.openxml4j.util.ZipSecureFile;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Reads a workbook laid out like {@link DataWorkbookWriter} writes it. Does not stop at the first mistake: people
 * want to fix all of them at once, so each is reported with its sheet and row, in Turkish like the workbook.
 */
final class DataWorkbookReader {

    /** Thrown when anything is wrong, however little: a half-read plan would be worse than none. */
    static final class InvalidWorkbookException extends Exception {
        private final transient List<String> problems;

        InvalidWorkbookException(List<String> problems) {
            super("The workbook has " + problems.size() + " problems");
            this.problems = List.copyOf(problems);
        }

        List<String> problems() { return problems; }
    }

    private static final Pattern DAY_AND_PERIODS = Pattern.compile("(\\p{L}+)(?:\\s+(\\d{1,2})(?:\\s*[-–]\\s*(\\d{1,2}))?)?\\.?");
    private static final Pattern MEETINGS_FORMAT = Pattern.compile("\\d{1,2}(\\s*\\+\\s*\\d{1,2})*");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("H:mm");

    static {
        // A small upload may not unpack into something that fills the memory.
        ZipSecureFile.setMaxEntrySize(100L * 1024 * 1024);
    }

    private final Workbook workbook;
    private final DataFormatter formatter = new DataFormatter(TURKISH);
    private final List<String> problems = new ArrayList<>();

    private DataWorkbookReader(Workbook workbook) {
        this.workbook = workbook;
        // Of a formula we want the result Excel saved, not its text.
        formatter.setUseCachedValuesForFormulaCells(true);
    }

    static PlanInput read(InputStream file) throws InvalidWorkbookException {
        try (Workbook workbook = new XSSFWorkbook(file)) {
            DataWorkbookReader reader = new DataWorkbookReader(workbook);
            PlanInput input = reader.read();
            if (!reader.problems.isEmpty()) {
                throw new InvalidWorkbookException(reader.problems);
            }
            return input;
        } catch (IOException | RuntimeException e) {
            // POI signals damaged, encrypted and foreign files with a variety of unrelated exceptions.
            throw new InvalidWorkbookException(List.of(
                    "Dosya okunamadı. Şifresiz bir Excel dosyası (.xlsx) olduğundan emin ol."));
        }
    }

    /** One filled row of a sheet, with its cells found by column name. */
    private record Line(String sheet, Row row, Map<String, Integer> columns) {
        Cell cell(String column) {
            Integer index = columns.get(key(column));
            return index == null ? null : row.getCell(index);
        }
    }

    private PlanInput read() {
        String name = general(PLAN_NAME);
        if (name.length() > 200) {
            problems.add(GENERAL + ": " + PLAN_NAME + " en çok 200 harf olabilir.");
        }
        List<DayOfWeek> days = days();
        Set<Integer> breaks = new LinkedHashSet<>();
        List<Period> periods = periods(breaks);

        Map<String, String> teacherIds = new HashMap<>();
        List<TeacherInput> teachers = new ArrayList<>();
        for (Line line : lines(TEACHERS, true)) {
            String teacher = newName(line, teacherIds);
            if (teacher != null) {
                teachers.add(new TeacherInput(teacher, teacher, unavailable(line, days, periods.size())));
            }
        }
        Map<String, String> roomIds = new HashMap<>();
        List<RoomInput> rooms = new ArrayList<>();
        for (Line line : lines(ROOMS, true)) {
            String room = newName(line, roomIds);
            RoomType type = roomType(line, TYPE);
            Integer capacity = count(line, CAPACITY);
            if (room != null && type != null && capacity != null) {
                rooms.add(new RoomInput(room, room, capacity, type));
            }
        }
        Map<String, String> groupIds = new HashMap<>();
        List<GroupInput> groups = new ArrayList<>();
        for (Line line : lines(GROUPS, true)) {
            String group = newName(line, groupIds);
            Integer size = count(line, SIZE);
            if (group != null && size != null) {
                groups.add(new GroupInput(group, group, size));
            }
        }

        /* Several lessons may share a name; only enrollments have to tell them apart. */
        Map<String, List<String>> sectionIds = new HashMap<>();
        Set<String> usedIds = new HashSet<>();
        List<SectionInput> sections = new ArrayList<>();
        for (Line line : lines(SECTIONS, true)) {
            String section = required(line, NAME);
            String teacher = reference(line, TEACHER, teacherIds, TEACHERS, true);
            List<Integer> meetings = meetings(line, periods.size());
            RoomType type = roomType(line, ROOM_TYPE);
            String preferred = reference(line, PREFERRED_ROOM, roomIds, ROOMS, false);
            List<String> attending = groupsOf(line, groupIds);
            if (section != null) {
                String id = section;
                for (int i = 2; !usedIds.add(id); i++) {
                    id = section + " (" + i + ")";
                }
                sectionIds.computeIfAbsent(key(section), _ -> new ArrayList<>()).add(id);
                sections.add(new SectionInput(id, section, teacher, meetings, type, preferred, attending));
            }
        }

        List<EnrollmentInput> enrollments = new ArrayList<>();
        Set<EnrollmentInput> seen = new HashSet<>();
        for (Line line : lines(ENROLLMENTS, false)) {
            String student = required(line, STUDENT);
            String section = required(line, SECTION);
            if (student == null || section == null) {
                continue;
            }
            List<String> ids = sectionIds.getOrDefault(key(section), List.of());
            if (ids.size() != 1) {
                problem(line, ids.isEmpty() ? "“" + section + "” " + SECTIONS + " sayfasında yok."
                        : "“" + section + "” adında birden çok ders var; " + SECTIONS + " sayfasında adlarını ayır.");
            } else if (seen.add(new EnrollmentInput(student, ids.getFirst()))) {
                enrollments.add(new EnrollmentInput(student, ids.getFirst()));
            }
        }
        if (!enrollments.isEmpty() && !groups.isEmpty()) {
            problems.add("Hem " + GROUPS + " hem " + ENROLLMENTS + " dolu. Yalnızca birini kullan.");
        }
        return new PlanInput(name, new Grid(days, periods, breaks), rooms, teachers, groups, sections, enrollments,
                Map.of(), List.of());
    }

    private String general(String label) {
        Sheet sheet = sheet(GENERAL, true);
        if (sheet == null) {
            return "";
        }
        for (Row row : sheet) {
            if (key(text(row.getCell(0))).equals(key(label)) && !text(row.getCell(1)).isEmpty()) {
                return text(row.getCell(1));
            }
        }
        problems.add(GENERAL + ": “" + label + "” boş.");
        return "";
    }

    private List<DayOfWeek> days() {
        Set<DayOfWeek> days = new TreeSet<>();
        for (String part : general(DAYS).split("[,;\\n]")) {
            if (!part.isBlank()) {
                DayOfWeek day = day(part);
                if (day == null) {
                    problems.add(GENERAL + ": “" + part.strip() + "” bir gün adı değil.");
                } else {
                    days.add(day);
                }
            }
        }
        return List.copyOf(days);
    }

    private static DayOfWeek day(String text) {
        return Arrays.stream(DayOfWeek.values()).filter(day -> key(dayName(day)).equals(key(text))).findFirst().orElse(null);
    }

    private List<Period> periods(Set<Integer> breaks) {
        List<Period> periods = new ArrayList<>();
        for (Line line : lines(PERIODS, true)) {
            LocalTime start = time(line, START);
            LocalTime end = time(line, END);
            if (start == null || end == null) {
                continue;
            }
            if (!start.isBefore(end)) {
                problem(line, "Bitiş, başlangıçtan sonra olmalı.");
            } else if (!periods.isEmpty() && start.isBefore(periods.getLast().end())) {
                problem(line, "Önceki ders saati bitmeden başlıyor.");
            }
            String breakAfter = key(text(line.cell(BREAK_AFTER)));
            if (breakAfter.equals(key(YES))) {
                breaks.add(periods.size());
            } else if (!breakAfter.isEmpty() && !breakAfter.equals("hayır")) {
                problem(line, "“" + BREAK_AFTER + "” sütununa Evet yaz ya da boş bırak.");
            }
            periods.add(new Period(start, end));
        }
        if (periods.isEmpty() || periods.size() > 24) {
            problems.add(PERIODS + ": 1 ile 24 arasında ders saati olmalı.");
        }
        return periods;
    }

    private LocalTime time(Line line, String column) {
        Cell cell = line.cell(column);
        if (cell != null && valueType(cell) == CellType.NUMERIC && cell.getNumericCellValue() >= 0
                && cell.getNumericCellValue() < 1) {
            return DateUtil.getLocalDateTime(cell.getNumericCellValue(), false, true).toLocalTime().withSecond(0).withNano(0);
        }
        String text = required(line, column);
        if (text == null) {
            return null;
        }
        try {
            return LocalTime.parse(text.replace('.', ':'), TIME);
        } catch (DateTimeParseException e) {
            problem(line, "“" + text + "” bir saat değil. 09:00 gibi yaz.");
            return null;
        }
    }

    private List<Slot> unavailable(Line line, List<DayOfWeek> days, int periods) {
        Set<Slot> slots = new LinkedHashSet<>();
        for (String part : text(line.cell(UNAVAILABLE)).split("[,;\\n]")) {
            if (part.isBlank()) {
                continue;
            }
            Matcher matcher = DAY_AND_PERIODS.matcher(part.strip());
            DayOfWeek day = matcher.matches() ? day(matcher.group(1)) : null;
            if (day == null) {
                problem(line, "“" + part.strip() + "” anlaşılmadı. “Pazartesi 1-4; Cuma 7; Salı” gibi yaz.");
                continue;
            }
            int from = matcher.group(2) == null ? 1 : Integer.parseInt(matcher.group(2));
            int to = matcher.group(2) == null ? periods : matcher.group(3) == null ? from : Integer.parseInt(matcher.group(3));
            if (from < 1 || to > periods || from > to) {
                problem(line, "“" + part.strip() + "”: ders saatleri 1 ile " + periods + " arasında olmalı.");
            } else if (days.contains(day)) {
                for (int period = from; period <= to; period++) {
                    slots.add(new Slot(day, period - 1));
                }
            }
        }
        return List.copyOf(slots);
    }

    private List<Integer> meetings(Line line, int periods) {
        String text = required(line, MEETINGS);
        if (text == null) {
            return List.of();
        }
        List<Integer> meetings = !MEETINGS_FORMAT.matcher(text).matches() ? List.of()
                : Arrays.stream(text.split("\\+")).map(part -> Integer.valueOf(part.strip())).toList();
        if (meetings.isEmpty() || meetings.contains(0)) {
            problem(line, "“" + text + "” anlaşılmadı. Haftalık saatleri 2+2+1 gibi yaz.");
        } else if (periods > 0 && meetings.stream().anyMatch(length -> length > periods)) {
            problem(line, "Bir günde yalnızca " + periods + " ders saati var; “" + text + "” sığmaz. 2+2+1 gibi böl.");
        }
        return meetings;
    }

    /** Separated by semicolons, or by commas as long as no group has a comma in its name. */
    private List<String> groupsOf(Line line, Map<String, String> groupIds) {
        Set<String> found = new LinkedHashSet<>();
        for (String part : text(line.cell(GROUPS)).split("[;\\n]")) {
            String whole = groupIds.get(key(part));
            if (whole != null) {
                found.add(whole);
                continue;
            }
            for (String piece : part.split(",")) {
                String id = groupIds.get(key(piece));
                if (id != null) {
                    found.add(id);
                } else if (!piece.isBlank()) {
                    problem(line, "“" + piece.strip() + "” " + GROUPS + " sayfasında yok.");
                }
            }
        }
        return List.copyOf(found);
    }

    private RoomType roomType(Line line, String column) {
        String text = required(line, column);
        if (text == null) {
            return null;
        }
        for (RoomType type : RoomType.values()) {
            if (key(ROOM_TYPES.get(type)).equals(key(text))) {
                return type;
            }
        }
        problem(line, "“" + text + "” bir mekân türü değil. Şunlardan biri olmalı: "
                + String.join(", ", Arrays.stream(RoomType.values()).map(ROOM_TYPES::get).toList()) + ".");
        return null;
    }

    private Integer count(Line line, String column) {
        String text = required(line, column);
        if (text == null) {
            return null;
        }
        if (text.matches("\\d{1,6}") && Integer.parseInt(text) > 0) {
            return Integer.valueOf(text);
        }
        problem(line, "“" + column + "” pozitif bir tam sayı olmalı, “" + text + "” değil.");
        return null;
    }

    /** The name also becomes the id, so it has to be unique within its sheet. */
    private String newName(Line line, Map<String, String> known) {
        String name = required(line, NAME);
        if (name != null && known.putIfAbsent(key(name), name) != null) {
            problem(line, "“" + name + "” bu sayfada ikinci kez geçiyor.");
            return null;
        }
        return name;
    }

    private String reference(Line line, String column, Map<String, String> known, String sheet, boolean required) {
        String name = required ? required(line, column) : text(line.cell(column));
        if (name == null || name.isEmpty()) {
            return null;
        }
        String id = known.get(key(name));
        if (id == null) {
            problem(line, "“" + name + "” " + sheet + " sayfasında yok.");
        }
        return id;
    }

    private String required(Line line, String column) {
        String text = text(line.cell(column));
        if (text.isEmpty()) {
            problem(line, "“" + column + "” boş.");
            return null;
        }
        return text;
    }

    private List<Line> lines(String name, boolean required) {
        Sheet sheet = sheet(name, required);
        if (sheet == null) {
            return List.of();
        }
        Row head = sheet.getRow(0);
        Map<String, Integer> columns = new HashMap<>();
        if (head != null) {
            head.forEach(cell -> columns.putIfAbsent(key(text(cell)), cell.getColumnIndex()));
        }
        List<String> missing = COLUMNS.get(name).stream().filter(column -> !columns.containsKey(key(column))).toList();
        if (!missing.isEmpty()) {
            problems.add(name + ": ilk satırda şu sütunlar eksik: " + String.join(", ", missing) + ".");
            return List.of();
        }
        List<Line> lines = new ArrayList<>();
        for (Row row : sheet) {
            Line line = new Line(name, row, columns);
            if (row.getRowNum() > 0 && COLUMNS.get(name).stream().anyMatch(column -> !text(line.cell(column)).isEmpty())) {
                lines.add(line);
            }
        }
        return lines;
    }

    private Sheet sheet(String name, boolean required) {
        for (Sheet sheet : workbook) {
            if (key(sheet.getSheetName()).equals(key(name))) {
                return sheet;
            }
        }
        String problem = "“" + name + "” sayfası yok. Şablondaki sayfa adlarını değiştirme.";
        if (required && !problems.contains(problem)) {
            problems.add(problem);
        }
        return null;
    }

    private String text(Cell cell) {
        return cell == null || valueType(cell) == CellType.ERROR ? ""
                : formatter.formatCellValue(cell).replace('\u00a0', ' ').strip();
    }

    private static CellType valueType(Cell cell) {
        return cell.getCellType() == CellType.FORMULA ? cell.getCachedFormulaResultType() : cell.getCellType();
    }

    private void problem(Line line, String message) {
        problems.add(line.sheet() + ", " + (line.row().getRowNum() + 1) + ". satır: " + message);
    }
}
