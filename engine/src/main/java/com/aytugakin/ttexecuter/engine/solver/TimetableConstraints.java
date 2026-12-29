package com.aytugakin.ttexecuter.engine.solver;

import static ai.timefold.solver.core.api.score.stream.ConstraintCollectors.toList;

import ai.timefold.solver.core.api.score.HardSoftScore;
import ai.timefold.solver.core.api.score.stream.Constraint;
import ai.timefold.solver.core.api.score.stream.ConstraintFactory;
import ai.timefold.solver.core.api.score.stream.ConstraintProvider;
import ai.timefold.solver.core.api.score.stream.Joiners;
import ai.timefold.solver.core.api.score.stream.bi.BiJoiner;
import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.StudentGroup;
import com.aytugakin.ttexecuter.engine.domain.TimeGrid;
import com.aytugakin.ttexecuter.engine.domain.Timeslot;
import java.util.Collection;
import java.util.Map;

/**
 * Hard constraints make a timetable valid; soft ones make it pleasant.
 * Weights are defaults: an institution can replace any of them through {@code Timetable}.
 */
public class TimetableConstraints implements ConstraintProvider {

    public static final String BLOCK_FITS_DAY = "Block fits day";
    public static final String ROOM_CONFLICT = "Room conflict";
    public static final String TEACHER_CONFLICT = "Teacher conflict";
    public static final String GROUP_CONFLICT = "Student group conflict";
    public static final String TEACHER_UNAVAILABLE = "Teacher unavailable";
    public static final String ROOM_CAPACITY = "Room capacity";
    public static final String ROOM_TYPE = "Room type";
    public static final String GROUP_GAPS = "Student gaps";
    public static final String TEACHER_GAPS = "Teacher gaps";
    public static final String SAME_SECTION_SAME_DAY = "Same section same day";
    public static final String PREFERRED_ROOM = "Preferred room";

    public static final Map<String, HardSoftScore> DEFAULT_WEIGHTS = Map.ofEntries(
            Map.entry(BLOCK_FITS_DAY, HardSoftScore.ONE_HARD),
            Map.entry(ROOM_CONFLICT, HardSoftScore.ONE_HARD),
            Map.entry(TEACHER_CONFLICT, HardSoftScore.ONE_HARD),
            Map.entry(GROUP_CONFLICT, HardSoftScore.ONE_HARD),
            Map.entry(TEACHER_UNAVAILABLE, HardSoftScore.ONE_HARD),
            Map.entry(ROOM_CAPACITY, HardSoftScore.ONE_HARD),
            Map.entry(ROOM_TYPE, HardSoftScore.ONE_HARD),
            Map.entry(GROUP_GAPS, HardSoftScore.ONE_SOFT),
            Map.entry(TEACHER_GAPS, HardSoftScore.ofSoft(10)),
            Map.entry(SAME_SECTION_SAME_DAY, HardSoftScore.ofSoft(50)),
            Map.entry(PREFERRED_ROOM, HardSoftScore.ofSoft(20)));

    @Override
    public Constraint[] defineConstraints(ConstraintFactory factory) {
        return new Constraint[] {
                blockFitsDay(factory),
                roomConflict(factory),
                teacherConflict(factory),
                groupConflict(factory),
                teacherUnavailable(factory),
                roomCapacity(factory),
                roomType(factory),
                groupGaps(factory),
                teacherGaps(factory),
                sameSectionSameDay(factory),
                preferredRoom(factory)
        };
    }

    Constraint blockFitsDay(ConstraintFactory factory) {
        return factory.forEach(Lesson.class)
                .join(TimeGrid.class)
                .filter((lesson, grid) -> !grid.fits(lesson.getStart(), lesson.getDuration()))
                .penalize(DEFAULT_WEIGHTS.get(BLOCK_FITS_DAY))
                .asConstraint(BLOCK_FITS_DAY);
    }

    Constraint roomConflict(ConstraintFactory factory) {
        return factory.forEachUniquePair(Lesson.class,
                        Joiners.equal(Lesson::getRoom), Joiners.equal(Lesson::getDay), overlappingPeriods())
                .penalize(DEFAULT_WEIGHTS.get(ROOM_CONFLICT))
                .asConstraint(ROOM_CONFLICT);
    }

    Constraint teacherConflict(ConstraintFactory factory) {
        return factory.forEachUniquePair(Lesson.class,
                        Joiners.equal(Lesson::getTeacherId), Joiners.equal(Lesson::getDay), overlappingPeriods())
                .penalize(DEFAULT_WEIGHTS.get(TEACHER_CONFLICT))
                .asConstraint(TEACHER_CONFLICT);
    }

    /** One penalty per lesson pair, however many groups they share. */
    Constraint groupConflict(ConstraintFactory factory) {
        return factory.forEachUniquePair(Lesson.class,
                        Joiners.equal(Lesson::getDay), overlappingPeriods(),
                        Joiners.containingAnyOf(Lesson::getGroups))
                .penalize(DEFAULT_WEIGHTS.get(GROUP_CONFLICT))
                .asConstraint(GROUP_CONFLICT);
    }

    /** One penalty per period taught while unavailable. */
    Constraint teacherUnavailable(ConstraintFactory factory) {
        return factory.forEach(Lesson.class)
                .filter(lesson -> unavailablePeriods(lesson) > 0)
                .penalize(DEFAULT_WEIGHTS.get(TEACHER_UNAVAILABLE), TimetableConstraints::unavailablePeriods)
                .asConstraint(TEACHER_UNAVAILABLE);
    }

    Constraint roomCapacity(ConstraintFactory factory) {
        return factory.forEach(Lesson.class)
                .filter(lesson -> lesson.getStudentCount() > lesson.getRoom().capacity())
                .penalize(DEFAULT_WEIGHTS.get(ROOM_CAPACITY))
                .asConstraint(ROOM_CAPACITY);
    }

    Constraint roomType(ConstraintFactory factory) {
        return factory.forEach(Lesson.class)
                .filter(lesson -> lesson.getRoom().type() != lesson.getSection().roomType())
                .penalize(DEFAULT_WEIGHTS.get(ROOM_TYPE))
                .asConstraint(ROOM_TYPE);
    }

    /** Counts idle student-periods, so a gap for 30 students outweighs a gap for one. */
    Constraint groupGaps(ConstraintFactory factory) {
        return factory.forEach(Lesson.class)
                .flatten(Lesson::getGroups)
                .groupBy((_, group) -> group, (lesson, _) -> lesson.getDay(), toList((lesson, _) -> lesson))
                .filter((_, _, lessons) -> idlePeriods(lessons) > 0)
                .penalize(DEFAULT_WEIGHTS.get(GROUP_GAPS),
                        (StudentGroup group, java.time.DayOfWeek _, java.util.List<Lesson> lessons) ->
                                (long) idlePeriods(lessons) * group.size())
                .asConstraint(GROUP_GAPS);
    }

    Constraint teacherGaps(ConstraintFactory factory) {
        return factory.forEach(Lesson.class)
                .groupBy(Lesson::getTeacherId, Lesson::getDay, toList())
                .filter((_, _, lessons) -> idlePeriods(lessons) > 0)
                .penalize(DEFAULT_WEIGHTS.get(TEACHER_GAPS), (_, _, lessons) -> idlePeriods(lessons))
                .asConstraint(TEACHER_GAPS);
    }

    Constraint sameSectionSameDay(ConstraintFactory factory) {
        return factory.forEachUniquePair(Lesson.class,
                        Joiners.equal(Lesson::getSectionId), Joiners.equal(Lesson::getDay))
                .penalize(DEFAULT_WEIGHTS.get(SAME_SECTION_SAME_DAY))
                .asConstraint(SAME_SECTION_SAME_DAY);
    }

    Constraint preferredRoom(ConstraintFactory factory) {
        return factory.forEach(Lesson.class)
                .filter(lesson -> lesson.getSection().preferredRoom() != null
                        && !lesson.getSection().preferredRoom().equals(lesson.getRoom()))
                .penalize(DEFAULT_WEIGHTS.get(PREFERRED_ROOM))
                .asConstraint(PREFERRED_ROOM);
    }

    private static BiJoiner<Lesson, Lesson> overlappingPeriods() {
        return Joiners.overlapping(Lesson::getFirstPeriod, Lesson::getEndPeriod);
    }

    private static int unavailablePeriods(Lesson lesson) {
        if (lesson.getTeacher().unavailable().isEmpty()) {
            return 0;
        }
        int count = 0;
        for (int period = lesson.getFirstPeriod(); period < lesson.getEndPeriod(); period++) {
            if (lesson.getTeacher().unavailable().contains(new Timeslot(lesson.getDay(), period))) {
                count++;
            }
        }
        return count;
    }

    /** Free periods between the first and last lesson of a day. */
    static int idlePeriods(Collection<Lesson> lessonsOfOneDay) {
        long busy = 0;
        for (Lesson lesson : lessonsOfOneDay) {
            busy |= lesson.getPeriodMask();
        }
        int span = Long.SIZE - Long.numberOfLeadingZeros(busy) - Long.numberOfTrailingZeros(busy);
        return busy == 0 ? 0 : span - Long.bitCount(busy);
    }
}
