package com.aytugakin.ttexecuter.engine.domain;

import ai.timefold.solver.core.api.domain.common.PlanningId;
import ai.timefold.solver.core.api.domain.entity.PlanningEntity;
import ai.timefold.solver.core.api.domain.entity.PlanningPin;
import ai.timefold.solver.core.api.domain.valuerange.ValueRangeProvider;
import ai.timefold.solver.core.api.domain.variable.PlanningVariable;
import java.time.DayOfWeek;
import java.util.List;
import java.util.stream.Stream;

/** One weekly meeting of a section. The solver decides when it starts and where it takes place. */
@PlanningEntity
public class Lesson {

    private String id;
    private Section section;
    private int duration;
    private List<StudentGroup> groups;
    private int studentCount;

    /** Candidates that already respect the rules concerning this lesson alone; keeps the search small. */
    @ValueRangeProvider(id = "starts")
    private List<Timeslot> possibleStarts = List.of();
    @ValueRangeProvider(id = "rooms")
    private List<Room> possibleRooms = List.of();

    @PlanningVariable(valueRangeProviderRefs = "starts")
    private Timeslot start;
    @PlanningVariable(valueRangeProviderRefs = "rooms")
    private Room room;

    /** A pinned lesson keeps its time and room when the timetable is solved again. */
    @PlanningPin
    private boolean pinned;

    /** Required by the solver when it clones solutions. */
    public Lesson() {}

    public Lesson(String id, Section section, int duration, List<StudentGroup> groups) {
        if (duration < 1) {
            throw new IllegalArgumentException("Lesson " + id + " must last at least one period");
        }
        this.id = id;
        this.section = section;
        this.duration = duration;
        this.groups = List.copyOf(groups);
        this.studentCount = groups.stream().mapToInt(StudentGroup::size).sum();
    }

    /** An independent lesson with the same place; everything immutable is shared. */
    Lesson copy() {
        Lesson copy = new Lesson(id, section, duration, groups);
        copy.possibleStarts = possibleStarts;
        copy.possibleRooms = possibleRooms;
        copy.pinned = pinned;
        return copy.assign(start, room);
    }

    /** Works out where this lesson could go at all, and fails early with a reason when it cannot go anywhere. */
    void findCandidates(TimeGrid grid, List<Room> rooms) {
        possibleStarts = grid.slots().stream().filter(slot -> grid.fits(slot, duration) && teacherIsFree(slot)).toList();
        possibleRooms = rooms.stream()
                .filter(r -> r.type() == section.roomType() && r.capacity() >= studentCount).toList();
        if (possibleStarts.isEmpty()) {
            throw new ImpossibleLessonException(ImpossibleLessonException.Reason.NO_TIME, this, "%s: no %d-period block fits the day while %s is available"
                    .formatted(id, duration, getTeacher().name()));
        }
        if (possibleRooms.isEmpty()) {
            throw new ImpossibleLessonException(ImpossibleLessonException.Reason.NO_ROOM, this, "%s: no %s has space for %d students"
                    .formatted(id, section.roomType(), studentCount));
        }
    }

    /**
     * Lets a lesson stay where someone put it by hand, even against the rules, so that it is scored and
     * reported as a violation instead of being rejected by the solver.
     */
    public void acceptCurrentPlace() {
        if (start != null && !possibleStarts.contains(start)) {
            possibleStarts = Stream.concat(possibleStarts.stream(), Stream.of(start)).toList();
        }
        if (room != null && !possibleRooms.contains(room)) {
            possibleRooms = Stream.concat(possibleRooms.stream(), Stream.of(room)).toList();
        }
    }

    private boolean teacherIsFree(Timeslot from) {
        for (int i = 0; i < duration; i++) {
            if (getTeacher().unavailable().contains(new Timeslot(from.day(), from.period() + i))) {
                return false;
            }
        }
        return true;
    }

    public Lesson assign(Timeslot start, Room room) {
        this.start = start;
        this.room = room;
        return this;
    }

    public Lesson pin() {
        if (start == null || room == null) {
            throw new IllegalStateException("Cannot pin unassigned lesson " + id);
        }
        this.pinned = true;
        return this;
    }

    public DayOfWeek getDay() {
        return start.day();
    }

    public int getFirstPeriod() {
        return start.period();
    }

    /** Exclusive. */
    public int getEndPeriod() {
        return start.period() + duration;
    }

    /** Bit {@code n} is set when the lesson occupies period {@code n}. */
    public long getPeriodMask() {
        return ((1L << duration) - 1) << start.period();
    }

    /**
     * Annotated here and not on the field: Timefold 2.9.0 derives getter names with the default locale,
     * so on a Turkish system it would look for "getİd" and fail.
     */
    @PlanningId
    public String getId() { return id; }

    public Section getSection() { return section; }
    public String getSectionId() { return section.id(); }
    public Teacher getTeacher() { return section.teacher(); }
    public String getTeacherId() { return section.teacher().id(); }
    public int getDuration() { return duration; }
    public List<StudentGroup> getGroups() { return groups; }
    public int getStudentCount() { return studentCount; }
    public List<Timeslot> getPossibleStarts() { return possibleStarts; }
    public List<Room> getPossibleRooms() { return possibleRooms; }
    public Timeslot getStart() { return start; }
    public void setStart(Timeslot start) { this.start = start; }
    public Room getRoom() { return room; }
    public void setRoom(Room room) { this.room = room; }
    public boolean isPinned() { return pinned; }

    @Override
    public String toString() {
        return id;
    }
}
