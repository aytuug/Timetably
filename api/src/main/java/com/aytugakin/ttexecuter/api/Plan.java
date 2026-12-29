package com.aytugakin.ttexecuter.api;

import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.Room;
import com.aytugakin.ttexecuter.engine.domain.Timeslot;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import java.time.DayOfWeek;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/** @param placements the best timetable so far, already filled in while solving; null when there is none */
record Plan(Summary summary, UUID runId, PlanInput input, List<Placement> placements) {

    enum Status { DRAFT, SOLVING, SOLVED, FAILED }

    record Score(long hard, long soft) {}

    /** @param score zero is perfect; a negative hard part means the timetable breaks a rule */
    record Summary(UUID id, String name, Status status, Score score, String error, Instant createdAt, Instant updatedAt) {}

    record Placement(String lessonId, DayOfWeek day, int period, String roomId) {

        static List<Placement> of(Timetable timetable) {
            return timetable.getLessons().stream()
                    .map(l -> new Placement(l.getId(), l.getDay(), l.getFirstPeriod(), l.getRoom().id())).toList();
        }
    }

    /** The input with every lesson put in its place. */
    Timetable timetable() {
        Timetable timetable = input.toTimetable();
        Map<String, Lesson> lessons = timetable.getLessons().stream()
                .collect(Collectors.toMap(Lesson::getId, Function.identity()));
        Map<String, Room> rooms = timetable.getRooms().stream().collect(Collectors.toMap(Room::id, Function.identity()));
        placements.forEach(p -> lessons.get(p.lessonId())
                .assign(new Timeslot(p.day(), p.period()), rooms.get(p.roomId())));
        return timetable;
    }
}
