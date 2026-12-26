package com.aytugakin.ttexecuter.engine.sample;

import ai.timefold.solver.core.api.score.HardSoftScore;
import com.aytugakin.ttexecuter.engine.domain.*;
import com.aytugakin.ttexecuter.engine.input.LessonFactory;
import com.aytugakin.ttexecuter.engine.solver.TimetableConstraints;
import java.time.DayOfWeek;
import java.util.*;

/**
 * Eight classes with a completely full 40-hour week, so there is no slack for students at all.
 * Each class splits in half for art and music, which must therefore run in parallel.
 */
public final class SampleHighSchool {

    private static final int MAX_TEACHER_HOURS = 22;

    private record Subject(String name, List<Integer> meetings, RoomType roomType) {
        int hours() {
            return meetings.stream().mapToInt(Integer::intValue).sum();
        }
    }

    private static final List<Subject> WHOLE_CLASS = List.of(
            new Subject("Edebiyat", List.of(2, 2, 1), RoomType.CLASSROOM),
            new Subject("Matematik", List.of(2, 2, 2), RoomType.CLASSROOM),
            new Subject("Fizik", List.of(2, 2), RoomType.CLASSROOM),
            new Subject("Kimya", List.of(2, 1), RoomType.CLASSROOM),
            new Subject("Biyoloji", List.of(2, 1), RoomType.CLASSROOM),
            new Subject("Tarih", List.of(2), RoomType.CLASSROOM),
            new Subject("Coğrafya", List.of(2), RoomType.CLASSROOM),
            new Subject("İngilizce", List.of(2, 2), RoomType.CLASSROOM),
            new Subject("Almanca", List.of(2), RoomType.CLASSROOM),
            new Subject("Din Kültürü", List.of(2), RoomType.CLASSROOM),
            new Subject("Beden Eğitimi", List.of(2), RoomType.SPORTS_HALL),
            new Subject("Bilişim", List.of(2), RoomType.COMPUTER_LAB),
            new Subject("Rehberlik", List.of(1), RoomType.CLASSROOM));

    private static final Subject ART = new Subject("Resim", List.of(2), RoomType.ART_ROOM);
    private static final Subject MUSIC = new Subject("Müzik", List.of(2), RoomType.MUSIC_ROOM);

    private SampleHighSchool() {}

    public static Timetable create() {
        List<Room> rooms = new ArrayList<>(List.of(
                new Room("SPOR", "Spor Salonu", 60, RoomType.SPORTS_HALL),
                new Room("BT", "Bilişim Laboratuvarı", 32, RoomType.COMPUTER_LAB),
                new Room("RESIM", "Resim Atölyesi", 20, RoomType.ART_ROOM),
                new Room("MUZIK", "Müzik Odası", 20, RoomType.MUSIC_ROOM)));
        List<Section> sections = new ArrayList<>();
        Map<String, List<StudentGroup>> attendance = new LinkedHashMap<>();
        TeacherPool teachers = new TeacherPool();

        for (int grade = 9; grade <= 12; grade++) {
            for (String branch : List.of("A", "B")) {
                String name = grade + "-" + branch;
                StudentGroup first = new StudentGroup(name + "/1", name + " 1. yarı", 15);
                StudentGroup second = new StudentGroup(name + "/2", name + " 2. yarı", 14);
                Room home = new Room(name, name + " Dersliği", 32, RoomType.CLASSROOM);
                rooms.add(home);
                for (Subject subject : WHOLE_CLASS) {
                    add(sections, attendance, name, subject, teachers, home, List.of(first, second));
                }
                add(sections, attendance, name, ART, teachers, home, List.of(first));
                add(sections, attendance, name, MUSIC, teachers, home, List.of(second));
            }
        }
        return new Timetable("Örnek Lise", SampleGrids.weekdays(8, 4), rooms,
                LessonFactory.fromGroups(sections, attendance),
                // Students may not be left unsupervised, so a gap makes the timetable invalid.
                Map.of(TimetableConstraints.GROUP_GAPS, HardSoftScore.ONE_HARD));
    }

    private static void add(List<Section> sections, Map<String, List<StudentGroup>> attendance, String className,
                            Subject subject, TeacherPool teachers, Room home, List<StudentGroup> groups) {
        String id = className + " " + subject.name();
        Room preferred = subject.roomType() == RoomType.CLASSROOM ? home : null;
        sections.add(new Section(id, id, teachers.next(subject), subject.meetings(), subject.roomType(), preferred));
        attendance.put(id, groups);
    }

    /** Fills one teacher up to the weekly limit before hiring the next. */
    private static final class TeacherPool {
        private final Map<String, Teacher> current = new HashMap<>();
        private final Map<String, Integer> hours = new HashMap<>();
        private final Map<String, Integer> hired = new HashMap<>();

        Teacher next(Subject subject) {
            String name = subject.name();
            if (!current.containsKey(name) || hours.get(name) + subject.hours() > MAX_TEACHER_HOURS) {
                int number = hired.merge(name, 1, Integer::sum);
                // The first teacher of each subject has one afternoon off. The days rotate: with everyone away at
                // once there would be fewer teachers than classes, and no valid timetable could exist.
                DayOfWeek dayOff = DayOfWeek.of(1 + hired.size() % 5);
                Set<Timeslot> away = number == 1 ? SampleGrids.periods(dayOff, 6, 8) : Set.of();
                current.put(name, new Teacher(name + "-" + number, name + " Öğretmeni " + number, away));
                hours.put(name, 0);
            }
            hours.merge(name, subject.hours(), Integer::sum);
            return current.get(name);
        }
    }
}
