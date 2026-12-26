package com.aytugakin.ttexecuter.engine.sample;

import com.aytugakin.ttexecuter.engine.domain.*;
import com.aytugakin.ttexecuter.engine.input.Enrollment;
import com.aytugakin.ttexecuter.engine.input.LessonFactory;
import java.time.DayOfWeek;
import java.util.*;

/**
 * Three departments over four years. Students pick one of three electives in years 3 and 4, and some
 * repeat a course from the year below, which is what ties the years' timetables together.
 */
public final class SampleUniversity {

    private static final List<String> DEPARTMENTS = List.of("BIL", "ELK", "END");
    private static final int CORE_COURSES = 5;
    private static final int TEACHERS_PER_DEPARTMENT = 8;
    private static final double REPEAT_RATE = 0.12;

    private SampleUniversity() {}

    public static Timetable create() {
        Random random = new Random(42);
        List<Section> sections = new ArrayList<>();
        List<Enrollment> enrollments = new ArrayList<>();

        for (String department : DEPARTMENTS) {
            List<Teacher> teachers = new ArrayList<>();
            for (int i = 1; i <= TEACHERS_PER_DEPARTMENT; i++) {
                DayOfWeek researchDay = DayOfWeek.of(1 + i % 5);
                Set<Timeslot> away = i % 2 == 0 ? SampleGrids.periods(researchDay, 0, 8) : Set.of();
                teachers.add(new Teacher(department + "-T" + i, department + " Öğretim Üyesi " + i, away));
            }
            int nextTeacher = 0;
            List<Section> previousYear = List.of();
            for (int year = 1; year <= 4; year++) {
                List<Section> core = new ArrayList<>();
                for (int n = 1; n <= CORE_COURSES; n++) {
                    Teacher teacher = teachers.get(nextTeacher++ % teachers.size());
                    boolean lab = n == CORE_COURSES;
                    core.add(new Section(department + year + "0" + n, department + " " + year + "0" + n, teacher,
                            n <= 2 ? List.of(2, 2) : lab ? List.of(2) : List.of(2, 1),
                            lab ? RoomType.COMPUTER_LAB : RoomType.CLASSROOM));
                }
                List<Section> electives = new ArrayList<>();
                for (int n = 1; year >= 3 && n <= 3; n++) {
                    electives.add(new Section(department + year + "5" + n, department + " " + year + "5" + n + " (Seçmeli)",
                            teachers.get(nextTeacher++ % teachers.size()), List.of(3), RoomType.CLASSROOM));
                }
                sections.addAll(core);
                sections.addAll(electives);

                int students = 35 + random.nextInt(16);
                for (int s = 1; s <= students; s++) {
                    String student = department + year + "-" + s;
                    core.forEach(section -> enrollments.add(new Enrollment(student, section.id())));
                    if (!electives.isEmpty()) {
                        enrollments.add(new Enrollment(student, electives.get(random.nextInt(3)).id()));
                    }
                    if (!previousYear.isEmpty() && random.nextDouble() < REPEAT_RATE) {
                        Section repeated = previousYear.get(random.nextInt(previousYear.size()));
                        enrollments.add(new Enrollment(student, repeated.id()));
                    }
                }
                previousYear = core;
            }
        }

        List<Room> rooms = new ArrayList<>();
        for (int i = 1; i <= 7; i++) {
            rooms.add(new Room("D" + i, "Derslik " + i, i <= 5 ? 70 : 30, RoomType.CLASSROOM));
        }
        rooms.add(new Room("LAB1", "Bilgisayar Lab 1", 65, RoomType.COMPUTER_LAB));
        rooms.add(new Room("LAB2", "Bilgisayar Lab 2", 65, RoomType.COMPUTER_LAB));

        return new Timetable("Örnek Üniversite", SampleGrids.weekdays(8, 4), rooms,
                LessonFactory.fromEnrollments(sections, enrollments));
    }
}
