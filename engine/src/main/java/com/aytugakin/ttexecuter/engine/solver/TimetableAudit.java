package com.aytugakin.ttexecuter.engine.solver;

import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.StudentGroup;
import com.aytugakin.ttexecuter.engine.domain.Timeslot;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Re-checks the hard rules with plain loops and no solver code, so a mistake in the constraints cannot
 * vouch for itself. An empty result means the timetable can be used.
 */
public final class TimetableAudit {

    private TimetableAudit() {}

    public record Violation(String rule, String detail, List<String> lessonIds) {}

    public static List<Violation> check(Timetable timetable) {
        List<Violation> found = new ArrayList<>();
        List<Lesson> placed = new ArrayList<>();
        for (Lesson lesson : timetable.getLessons()) {
            if (lesson.getStart() == null || lesson.getRoom() == null) {
                found.add(new Violation("Unassigned", lesson + " has no time or room", List.of(lesson.getId())));
                continue;
            }
            placed.add(lesson);
            checkAlone(timetable, lesson, found);
        }
        for (int i = 0; i < placed.size(); i++) {
            for (int j = i + 1; j < placed.size(); j++) {
                checkPair(placed.get(i), placed.get(j), found);
            }
        }
        return found;
    }

    private static void checkAlone(Timetable timetable, Lesson lesson, List<Violation> found) {
        if (!timetable.getGrid().fits(lesson.getStart(), lesson.getDuration())) {
            found.add(new Violation(TimetableConstraints.BLOCK_FITS_DAY, lesson + " at " + lesson.getStart(), List.of(lesson.getId())));
        }
        for (Timeslot slot : occupied(lesson)) {
            if (lesson.getTeacher().unavailable().contains(slot)) {
                found.add(new Violation(TimetableConstraints.TEACHER_UNAVAILABLE,
                        lesson.getTeacher().name() + " for " + lesson + " at " + slot, List.of(lesson.getId())));
            }
        }
        int students = lesson.getGroups().stream().mapToInt(StudentGroup::size).sum();
        if (students > lesson.getRoom().capacity()) {
            found.add(new Violation(TimetableConstraints.ROOM_CAPACITY,
                    lesson + ": " + students + " students in " + lesson.getRoom().name(), List.of(lesson.getId())));
        }
        if (lesson.getRoom().type() != lesson.getSection().roomType()) {
            found.add(new Violation(TimetableConstraints.ROOM_TYPE, lesson + " in " + lesson.getRoom().name(), List.of(lesson.getId())));
        }
    }

    private static void checkPair(Lesson a, Lesson b, List<Violation> found) {
        if (Collections.disjoint(occupied(a), occupied(b))) {
            return;
        }
        String pair = a + " and " + b;
        List<String> ids = List.of(a.getId(), b.getId());
        if (a.getRoom().id().equals(b.getRoom().id())) {
            found.add(new Violation(TimetableConstraints.ROOM_CONFLICT, pair + " in " + a.getRoom().name(), ids));
        }
        if (a.getTeacher().id().equals(b.getTeacher().id())) {
            found.add(new Violation(TimetableConstraints.TEACHER_CONFLICT, pair + " for " + a.getTeacher().name(), ids));
        }
        if (!Collections.disjoint(a.getGroups(), b.getGroups())) {
            found.add(new Violation(TimetableConstraints.GROUP_CONFLICT, pair, ids));
        }
    }

    private static Set<Timeslot> occupied(Lesson lesson) {
        Set<Timeslot> slots = new HashSet<>();
        for (int i = 0; i < lesson.getDuration(); i++) {
            slots.add(new Timeslot(lesson.getStart().day(), lesson.getStart().period() + i));
        }
        return slots;
    }
}
