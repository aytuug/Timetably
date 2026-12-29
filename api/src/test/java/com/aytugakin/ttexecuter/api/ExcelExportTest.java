package com.aytugakin.ttexecuter.api;

import static org.assertj.core.api.Assertions.assertThat;

import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.Timeslot;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.sample.SampleHighSchool;
import java.io.ByteArrayInputStream;
import java.time.DayOfWeek;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;

class ExcelExportTest {

    /** Everything at once on Monday morning: clashing lessons must neither break the file nor go missing. */
    @Test
    void showsClashingLessonsTogetherAndWarns() throws Exception {
        Timetable timetable = SampleHighSchool.create();
        for (Lesson lesson : timetable.getLessons()) {
            lesson.assign(new Timeslot(DayOfWeek.MONDAY, 0), timetable.getRooms().getFirst());
        }
        try (var workbook = new XSSFWorkbook(new ByteArrayInputStream(ExcelExport.of(timetable, false)))) {
            assertThat(workbook.getSheet("Program").getRow(0).getCell(0).getStringCellValue()).startsWith("DİKKAT");
            assertThat(workbook.getSheet("Program").getRow(2).getCell(0).getStringCellValue()).isEqualTo("Pazartesi");
            var groups = workbook.getSheet("Gruplar");
            assertThat(groups.getRow(0).getCell(0).getStringCellValue()).isEqualTo("9-A 1. yarı");
            assertThat(groups.getRow(2).getCell(1).getStringCellValue()).contains("9-A Edebiyat", "9-A Fizik");
        }
    }

    @Test
    void longLessonsAreOneMergedCell() throws Exception {
        Timetable timetable = SampleHighSchool.create();
        // The first lesson lasts two periods and has Monday to itself.
        for (Lesson lesson : timetable.getLessons()) {
            lesson.assign(new Timeslot(DayOfWeek.FRIDAY, 0), timetable.getRooms().getFirst());
        }
        timetable.getLessons().getFirst().setStart(new Timeslot(DayOfWeek.MONDAY, 0));
        try (var workbook = new XSSFWorkbook(new ByteArrayInputStream(ExcelExport.of(timetable, true)))) {
            assertThat(workbook.getSheet("Gruplar").getMergedRegions()).contains(new CellRangeAddress(2, 3, 1, 1));
        }
    }
}
