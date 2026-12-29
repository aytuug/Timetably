package com.aytugakin.ttexecuter.api;

import ai.timefold.solver.core.api.score.HardSoftScore;
import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.Room;
import com.aytugakin.ttexecuter.engine.domain.RoomType;
import com.aytugakin.ttexecuter.engine.domain.Section;
import com.aytugakin.ttexecuter.engine.domain.StudentGroup;
import com.aytugakin.ttexecuter.engine.domain.Teacher;
import com.aytugakin.ttexecuter.engine.domain.TimeGrid;
import com.aytugakin.ttexecuter.engine.domain.Timeslot;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.input.Enrollment;
import com.aytugakin.ttexecuter.engine.input.LessonFactory;
import com.aytugakin.ttexecuter.engine.solver.TimetableConstraints;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Everything needed to build a timetable. Who attends a section is given in one of two ways: schools list
 * {@code groups} and name them in each section; universities leave both empty and send {@code enrollments}.
 */
public record PlanInput(
        @NotBlank @Size(max = 200) String name,
        @NotNull @Valid Grid grid,
        @NotNull List<@NotNull @Valid RoomInput> rooms,
        @NotNull List<@NotNull @Valid TeacherInput> teachers,
        List<@NotNull @Valid GroupInput> groups,
        @NotNull List<@NotNull @Valid SectionInput> sections,
        List<@NotNull @Valid EnrollmentInput> enrollments,
        Map<String, @NotNull @Valid Weight> weights,
        List<@NotNull @Valid Pin> pins) {

    public record Grid(@NotEmpty List<@NotNull DayOfWeek> days,
                       @NotEmpty @Size(max = 24) List<@NotNull @Valid Period> periods,
                       Set<@NotNull Integer> breakAfter) {
        public Grid {
            breakAfter = breakAfter == null ? Set.of() : breakAfter;
        }
    }

    public record Period(@NotNull LocalTime start, @NotNull LocalTime end) {}

    public record Slot(@NotNull DayOfWeek day, @Min(0) int period) {}

    public record RoomInput(@NotBlank String id, @NotBlank String name, @Min(1) int capacity, @NotNull RoomType type) {}

    public record TeacherInput(@NotBlank String id, @NotBlank String name, List<@NotNull @Valid Slot> unavailable) {
        public TeacherInput {
            unavailable = orEmpty(unavailable);
        }
    }

    public record GroupInput(@NotBlank String id, @NotBlank String name, @Min(1) int size) {}

    /** @param meetings length in periods of each weekly meeting */
    public record SectionInput(@NotBlank String id, @NotBlank String name, @NotBlank String teacherId,
                               @NotEmpty List<@NotNull @Min(1) @Max(24) Integer> meetings,
                               @NotNull RoomType roomType, String preferredRoomId, List<@NotBlank String> groupIds) {
        public SectionInput {
            groupIds = orEmpty(groupIds);
        }
    }

    public record EnrollmentInput(@NotBlank String studentId, @NotBlank String sectionId) {}

    /** How much one breach of a rule costs. Any hard cost makes the timetable invalid. */
    public record Weight(@Min(0) @Max(1_000_000) long hard, @Min(0) @Max(1_000_000) long soft) {}

    /** Keeps a lesson, e.g. "9-A Fizik#1" for the section's first meeting, where a person put it. */
    public record Pin(@NotBlank String lessonId, @NotNull DayOfWeek day, @Min(0) int period, @NotBlank String roomId) {}

    public PlanInput {
        groups = orEmpty(groups);
        enrollments = orEmpty(enrollments);
        weights = weights == null ? Map.of() : weights;
        pins = orEmpty(pins);
    }

    /** Fixes the lesson at the given place instead of where it was fixed before, if anywhere. */
    PlanInput withPin(Pin pin) {
        List<Pin> changed = new ArrayList<>(withoutPin(pin.lessonId()).pins());
        changed.add(pin);
        return new PlanInput(name, grid, rooms, teachers, groups, sections, enrollments, weights, changed);
    }

    PlanInput withoutPin(String lessonId) {
        return new PlanInput(name, grid, rooms, teachers, groups, sections, enrollments, weights,
                pins.stream().filter(pin -> !pin.lessonId().equals(lessonId)).toList());
    }

    private static <T> List<T> orEmpty(List<T> list) {
        return list == null ? List.of() : list;
    }

    /** References that lead nowhere, duplicates and contradictions; everything annotations cannot express. */
    List<String> problems() {
        List<String> problems = new ArrayList<>();
        Set<String> roomIds = ids("room", rooms, RoomInput::id, problems);
        Set<String> teacherIds = ids("teacher", teachers, TeacherInput::id, problems);
        Set<String> groupIds = ids("group", groups, GroupInput::id, problems);
        Set<String> sectionIds = ids("section", sections, SectionInput::id, problems);
        ids("day", grid.days(), DayOfWeek::toString, problems);
        ids("pin for lesson", pins, Pin::lessonId, problems);

        LocalTime previousEnd = LocalTime.MIN;
        for (Period period : grid.periods()) {
            if (!period.start().isBefore(period.end()) || period.start().isBefore(previousEnd)) {
                problems.add("Period " + period.start() + "-" + period.end() + " ends before it starts, or overlaps the one before");
            }
            previousEnd = period.end();
        }
        Map<String, SectionInput> sectionByLesson = new HashMap<>();
        for (SectionInput section : sections) {
            require(teacherIds, section.teacherId(), "Section " + section.id() + ": unknown teacher ", problems);
            if (section.preferredRoomId() != null) {
                require(roomIds, section.preferredRoomId(), "Section " + section.id() + ": unknown room ", problems);
            }
            section.groupIds().forEach(id ->
                    require(groupIds, id, "Section " + section.id() + ": unknown group ", problems));
            if (new HashSet<>(section.groupIds()).size() < section.groupIds().size()) {
                problems.add("Section " + section.id() + " lists a group twice");
            }
            for (int i = 1; i <= section.meetings().size(); i++) {
                if (sectionByLesson.put(section.id() + "#" + i, section) != null) {
                    problems.add("Two lessons would be called " + section.id() + "#" + i);
                }
            }
        }
        if (!enrollments.isEmpty() && !groups.isEmpty()) {
            problems.add("Give either groups or enrollments, not both");
        }
        enrollments.forEach(e -> require(sectionIds, e.sectionId(), "Student " + e.studentId() + ": unknown section ", problems));
        weights.keySet().forEach(rule ->
                require(TimetableConstraints.DEFAULT_WEIGHTS.keySet(), rule, "Unknown rule ", problems));
        for (Pin pin : pins) {
            require(sectionByLesson.keySet(), pin.lessonId(), "Pin: unknown lesson ", problems);
            require(roomIds, pin.roomId(), "Pin " + pin.lessonId() + ": unknown room ", problems);
            if (!grid.days().contains(pin.day()) || pin.period() >= grid.periods().size()) {
                problems.add("Pin " + pin.lessonId() + ": " + pin.day() + " period " + pin.period() + " is not in the week");
            }
        }
        return problems;
    }

    private static <T> Set<String> ids(String what, List<T> values, Function<T, String> id, List<String> problems) {
        Set<String> ids = new LinkedHashSet<>();
        for (T value : values) {
            if (!ids.add(id.apply(value))) {
                problems.add("Duplicate " + what + " " + id.apply(value));
            }
        }
        return ids;
    }

    private static void require(Set<String> known, String id, String message, List<String> problems) {
        if (!known.contains(id)) {
            problems.add(message + id);
        }
    }

    /**
     * @throws com.aytugakin.ttexecuter.engine.domain.ImpossibleLessonException when some lesson cannot go anywhere
     */
    Timetable toTimetable() {
        Map<String, Room> roomsById = new LinkedHashMap<>();
        rooms.forEach(r -> roomsById.put(r.id(), new Room(r.id(), r.name(), r.capacity(), r.type())));
        Map<String, Teacher> teachersById = new HashMap<>();
        teachers.forEach(t -> teachersById.put(t.id(), new Teacher(t.id(), t.name(), t.unavailable().stream()
                .map(slot -> new Timeslot(slot.day(), slot.period())).collect(Collectors.toSet()))));
        Map<String, StudentGroup> groupsById = new HashMap<>();
        groups.forEach(g -> groupsById.put(g.id(), new StudentGroup(g.id(), g.name(), g.size())));
        List<Section> engineSections = sections.stream()
                .map(s -> new Section(s.id(), s.name(), teachersById.get(s.teacherId()), s.meetings(), s.roomType(),
                        s.preferredRoomId() == null ? null : roomsById.get(s.preferredRoomId())))
                .toList();

        List<Lesson> lessons = enrollments.isEmpty()
                ? LessonFactory.fromGroups(engineSections, sections.stream().collect(Collectors.toMap(SectionInput::id,
                        s -> s.groupIds().stream().map(groupsById::get).toList())))
                : LessonFactory.fromEnrollments(engineSections, enrollments.stream()
                        .map(e -> new Enrollment(e.studentId(), e.sectionId())).toList());
        Map<String, Pin> pinsByLesson = pins.stream().collect(Collectors.toMap(Pin::lessonId, Function.identity()));
        for (Lesson lesson : lessons) {
            Pin pin = pinsByLesson.get(lesson.getId());
            if (pin != null) {
                lesson.assign(new Timeslot(pin.day(), pin.period()), roomsById.get(pin.roomId())).pin();
            }
        }
        TimeGrid engineGrid = new TimeGrid(grid.days(),
                grid.periods().stream().map(p -> new TimeGrid.Period(p.start(), p.end())).toList(), grid.breakAfter());
        Map<String, HardSoftScore> engineWeights = new HashMap<>();
        weights.forEach((rule, weight) -> engineWeights.put(rule, HardSoftScore.of(weight.hard(), weight.soft())));
        return new Timetable(name, engineGrid, List.copyOf(roomsById.values()), lessons, engineWeights);
    }

    /** The other way round, so that the built-in samples can be loaded, looked at and edited. */
    static PlanInput of(Timetable timetable) {
        Map<String, Teacher> teachers = new LinkedHashMap<>();
        Map<String, StudentGroup> groups = new LinkedHashMap<>();
        Map<String, SectionInput> sections = new LinkedHashMap<>();
        for (Lesson lesson : timetable.getLessons()) {
            Section section = lesson.getSection();
            teachers.put(section.teacher().id(), section.teacher());
            lesson.getGroups().forEach(group -> groups.put(group.id(), group));
            sections.put(section.id(), new SectionInput(section.id(), section.name(), section.teacher().id(),
                    section.meetings(), section.roomType(),
                    section.preferredRoom() == null ? null : section.preferredRoom().id(),
                    lesson.getGroups().stream().map(StudentGroup::id).toList()));
        }
        TimeGrid grid = timetable.getGrid();
        Map<String, Weight> weights = new LinkedHashMap<>();
        for (String rule : timetable.getWeights().getKnownConstraintIds()) {
            HardSoftScore weight = timetable.getWeights().getConstraintWeight(rule);
            weights.put(rule, new Weight(weight.hardScore(), weight.softScore()));
        }
        return new PlanInput(timetable.getName(),
                new Grid(grid.days(), grid.periods().stream().map(p -> new Period(p.start(), p.end())).toList(),
                        grid.breakAfter()),
                timetable.getRooms().stream()
                        .map(r -> new RoomInput(r.id(), r.name(), r.capacity(), r.type())).toList(),
                teachers.values().stream().map(t -> new TeacherInput(t.id(), t.name(), t.unavailable().stream()
                        .map(slot -> new Slot(slot.day(), slot.period())).toList())).toList(),
                groups.values().stream().map(g -> new GroupInput(g.id(), g.name(), g.size())).toList(),
                List.copyOf(sections.values()), List.of(), weights, List.of());
    }
}
