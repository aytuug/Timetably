package com.aytugakin.ttexecuter.engine.domain;

import ai.timefold.solver.core.api.domain.solution.ConstraintWeightOverrides;
import ai.timefold.solver.core.api.domain.solution.PlanningEntityCollectionProperty;
import ai.timefold.solver.core.api.domain.solution.PlanningScore;
import ai.timefold.solver.core.api.domain.solution.PlanningSolution;
import ai.timefold.solver.core.api.domain.solution.ProblemFactCollectionProperty;
import ai.timefold.solver.core.api.domain.solution.ProblemFactProperty;
import ai.timefold.solver.core.api.score.HardSoftScore;
import java.util.List;
import java.util.Map;

/** The problem before solving, and the timetable after. */
@PlanningSolution
public class Timetable {

    private String name;

    @ProblemFactProperty
    private TimeGrid grid;

    @ProblemFactCollectionProperty
    private List<Timeslot> slots;

    @ProblemFactCollectionProperty
    private List<Room> rooms;

    @PlanningEntityCollectionProperty
    private List<Lesson> lessons;

    private ConstraintWeightOverrides<HardSoftScore> weights;

    @PlanningScore
    private HardSoftScore score;

    /** Required by the solver when it clones solutions. */
    public Timetable() {}

    public Timetable(String name, TimeGrid grid, List<Room> rooms, List<Lesson> lessons) {
        this(name, grid, rooms, lessons, Map.of());
    }

    /** @param weights replaces default constraint weights by constraint name, per institution */
    public Timetable(String name, TimeGrid grid, List<Room> rooms, List<Lesson> lessons,
                     Map<String, HardSoftScore> weights) {
        this.name = name;
        this.grid = grid;
        this.slots = grid.slots();
        this.rooms = List.copyOf(rooms);
        this.lessons = List.copyOf(lessons);
        this.lessons.forEach(lesson -> lesson.findCandidates(grid, this.rooms));
        this.weights = ConstraintWeightOverrides.of(weights);
    }

    /** Same problem with its own lessons, so that placing them leaves this timetable untouched. */
    public Timetable copy() {
        Timetable copy = new Timetable();
        copy.name = name;
        copy.grid = grid;
        copy.slots = slots;
        copy.rooms = rooms;
        copy.lessons = lessons.stream().map(Lesson::copy).toList();
        copy.weights = weights;
        copy.score = score;
        return copy;
    }

    public String getName() { return name; }
    public TimeGrid getGrid() { return grid; }
    public List<Timeslot> getSlots() { return slots; }
    public List<Room> getRooms() { return rooms; }
    public List<Lesson> getLessons() { return lessons; }
    public ConstraintWeightOverrides<HardSoftScore> getWeights() { return weights; }
    public void setWeights(ConstraintWeightOverrides<HardSoftScore> weights) { this.weights = weights; }
    public HardSoftScore getScore() { return score; }
    public void setScore(HardSoftScore score) { this.score = score; }
}
