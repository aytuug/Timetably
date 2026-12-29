package com.aytugakin.ttexecuter.api;

import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.Room;
import com.aytugakin.ttexecuter.engine.domain.StudentGroup;
import com.aytugakin.ttexecuter.engine.domain.TimeGrid;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.DayOfWeek;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.PrintSetup;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * A workbook with one filterable list of all lessons, then a printable week, one per page, for every student
 * group, teacher and room.
 */
final class ExcelExport {

    private static final Locale TURKISH = Locale.of("tr");

    private final XSSFWorkbook workbook = new XSSFWorkbook();
    private final Timetable timetable;
    private final TimeGrid grid;
    private final CellStyle title = style(false, true);
    private final CellStyle header = style(true, true);
    private final CellStyle cell = style(true, false);

    private ExcelExport(Timetable timetable) {
        this.timetable = timetable;
        this.grid = timetable.getGrid();
        header.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
        header.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        title.setAlignment(HorizontalAlignment.LEFT);
        title.setWrapText(false);
    }

    static byte[] of(Timetable timetable, boolean valid) {
        ExcelExport export = new ExcelExport(timetable);
        try (export.workbook; var out = new ByteArrayOutputStream()) {
            export.list(valid);
            Function<Lesson, String> groups = ExcelExport::groupNames;
            Function<Lesson, String> teacher = lesson -> lesson.getTeacher().name();
            Function<Lesson, String> room = lesson -> lesson.getRoom().name();
            export.weeks("Gruplar", Lesson::getGroups, StudentGroup::name, teacher, room);
            export.weeks("Öğretmenler", lesson -> List.of(lesson.getTeacher()), t -> t.name(), groups, room);
            export.weeks("Mekânlar", lesson -> List.of(lesson.getRoom()), Room::name, teacher, groups);
            export.workbook.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private void list(boolean valid) {
        Sheet sheet = workbook.createSheet("Program");
        int top = 0;
        if (!valid) {
            text(sheet.createRow(top++), 0, "DİKKAT: Bu program zorunlu kuralların hepsine uymuyor.", title);
        }
        List<String> columns = List.of("Gün", "Başlangıç", "Bitiş", "Ders", "Öğretmen", "Mekân", "Gruplar", "Öğrenci");
        int[] widths = {12, 11, 11, 32, 28, 24, 40, 10};
        Row head = sheet.createRow(top);
        for (int i = 0; i < widths.length; i++) {
            text(head, i, columns.get(i), header);
            sheet.setColumnWidth(i, widths[i] * 256);
        }
        List<Lesson> lessons = timetable.getLessons().stream()
                .sorted(Comparator.comparing((Lesson l) -> grid.days().indexOf(l.getDay()))
                        .thenComparing(Lesson::getFirstPeriod).thenComparing(Lesson::getId))
                .toList();
        int number = top;
        for (Lesson lesson : lessons) {
            Row row = sheet.createRow(++number);
            text(row, 0, dayName(lesson.getDay()), cell);
            text(row, 1, grid.periods().get(lesson.getFirstPeriod()).start().toString(), cell);
            text(row, 2, grid.periods().get(lastPeriod(lesson)).end().toString(), cell);
            text(row, 3, lesson.getSection().name(), cell);
            text(row, 4, lesson.getTeacher().name(), cell);
            text(row, 5, lesson.getRoom().name(), cell);
            text(row, 6, groupNames(lesson), cell);
            var students = row.createCell(7);
            students.setCellValue(lesson.getStudentCount());
            students.setCellStyle(cell);
        }
        sheet.setAutoFilter(new CellRangeAddress(top, number, 0, widths.length - 1));
        sheet.createFreezePane(0, top + 1);
        sheet.setRepeatingRows(new CellRangeAddress(top, top, -1, -1));
        landscape(sheet);
    }

    /** One week per owner (a group, teacher or room), each saying the two things its owner does not know. */
    private <T> void weeks(String sheetName, Function<Lesson, List<T>> ownersOf, Function<T, String> name,
                           Function<Lesson, String> firstDetail, Function<Lesson, String> secondDetail) {
        Sheet sheet = workbook.createSheet(sheetName);
        sheet.setColumnWidth(0, 14 * 256);
        for (int d = 1; d <= grid.days().size(); d++) {
            sheet.setColumnWidth(d, 26 * 256);
        }
        Map<T, List<Lesson>> lessonsByOwner = new LinkedHashMap<>();
        timetable.getLessons().forEach(lesson -> ownersOf.apply(lesson).forEach(owner ->
                lessonsByOwner.computeIfAbsent(owner, _ -> new ArrayList<>()).add(lesson)));

        int number = 0;
        for (var entry : lessonsByOwner.entrySet()) {
            if (number > 0) {
                sheet.setRowBreak(number - 1);
            }
            text(sheet.createRow(number++), 0, name.apply(entry.getKey()), title);
            Row head = sheet.createRow(number++);
            text(head, 0, "Saat", header);
            for (int d = 0; d < grid.days().size(); d++) {
                text(head, d + 1, dayName(grid.days().get(d)), header);
            }
            int firstRow = number;
            for (TimeGrid.Period period : grid.periods()) {
                Row row = sheet.createRow(number++);
                row.setHeightInPoints(48);
                text(row, 0, period.start() + "-" + period.end(), header);
            }
            for (int d = 0; d < grid.days().size(); d++) {
                fillDay(sheet, firstRow, d, entry.getValue(), lesson -> lesson.getSection().name() + "\n"
                        + firstDetail.apply(lesson) + "\n" + secondDetail.apply(lesson));
            }
            number++;
        }
        landscape(sheet);
    }

    /** Merges the cells of a long lesson. Where lessons clash, the cell shows all of them. */
    private void fillDay(Sheet sheet, int firstRow, int day, List<Lesson> lessons, Function<Lesson, String> label) {
        int periods = grid.periods().size();
        int from = 0;
        while (from < periods) {
            List<Lesson> here = at(lessons, day, from);
            int to = from + 1;
            while (!here.isEmpty() && to < periods && at(lessons, day, to).equals(here)) {
                to++;
            }
            for (int period = from; period < to; period++) {
                text(sheet.getRow(firstRow + period), day + 1,
                        period == from ? here.stream().map(label).collect(Collectors.joining("\n---\n")) : "", cell);
            }
            if (to - from > 1) {
                sheet.addMergedRegion(new CellRangeAddress(firstRow + from, firstRow + to - 1, day + 1, day + 1));
            }
            from = to;
        }
    }

    private List<Lesson> at(List<Lesson> lessons, int day, int period) {
        return lessons.stream().filter(l -> l.getDay() == grid.days().get(day)
                && l.getFirstPeriod() <= period && period < l.getEndPeriod()).toList();
    }

    /** A lesson pinned at the very end of the day may run past it. */
    private int lastPeriod(Lesson lesson) {
        return Math.min(lesson.getEndPeriod(), grid.periods().size()) - 1;
    }

    private static String groupNames(Lesson lesson) {
        return lesson.getGroups().stream().map(StudentGroup::name).collect(Collectors.joining(", "));
    }

    private static String dayName(DayOfWeek day) {
        return day.getDisplayName(TextStyle.FULL, TURKISH);
    }

    private static void text(Row row, int column, String value, CellStyle style) {
        var cell = row.createCell(column);
        // Excel's limit for one cell; a timetable full of clashes could exceed it.
        cell.setCellValue(value.length() > 32_767 ? value.substring(0, 32_767) : value);
        cell.setCellStyle(style);
    }

    private static void landscape(Sheet sheet) {
        sheet.setFitToPage(true);
        PrintSetup print = sheet.getPrintSetup();
        print.setPaperSize(PrintSetup.A4_PAPERSIZE);
        print.setLandscape(true);
        print.setFitWidth((short) 1);
        print.setFitHeight((short) 0);
    }

    private CellStyle style(boolean border, boolean bold) {
        CellStyle style = workbook.createCellStyle();
        style.setWrapText(true);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        if (border) {
            style.setBorderTop(BorderStyle.THIN);
            style.setBorderBottom(BorderStyle.THIN);
            style.setBorderLeft(BorderStyle.THIN);
            style.setBorderRight(BorderStyle.THIN);
        }
        Font font = workbook.createFont();
        font.setBold(bold);
        style.setFont(font);
        return style;
    }
}
