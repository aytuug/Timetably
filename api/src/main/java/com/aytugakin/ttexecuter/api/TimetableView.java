package com.aytugakin.ttexecuter.api;

import com.aytugakin.ttexecuter.engine.domain.StudentGroup;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.solver.TimetableAudit;
import com.aytugakin.ttexecuter.engine.solver.TimetableSolver;
import java.time.DayOfWeek;
import java.util.List;

/**
 * @param valid      whether no hard rule is broken
 * @param costs      what each rule that is not fully met costs
 * @param violations which lessons clash or are misplaced
 * @param groups     includes the ones derived from enrollments, which the input does not list
 */
record TimetableView(boolean valid, List<RuleCost> costs, List<TimetableAudit.Violation> violations,
                     List<StudentGroup> groups, List<LessonView> lessons) {

    record RuleCost(String rule, long hard, long soft) {}

    record LessonView(String id, String sectionId, List<String> groupIds, int studentCount, String roomId,
                      DayOfWeek day, int period, int duration, boolean pinned) {}

    static TimetableView of(Plan plan) {
        Timetable timetable = plan.timetable();
        List<RuleCost> costs = TimetableSolver.scoreByRule(timetable).entrySet().stream()
                .map(e -> new RuleCost(e.getKey(), -e.getValue().hardScore(), -e.getValue().softScore())).toList();
        return new TimetableView(costs.stream().allMatch(cost -> cost.hard() == 0), costs,
                TimetableAudit.check(timetable),
                timetable.getLessons().stream().flatMap(l -> l.getGroups().stream()).distinct().toList(),
                timetable.getLessons().stream().map(l -> new LessonView(l.getId(), l.getSectionId(),
                        l.getGroups().stream().map(StudentGroup::id).toList(), l.getStudentCount(),
                        l.getRoom().id(), l.getDay(), l.getFirstPeriod(), l.getDuration(), l.isPinned())).toList());
    }
}
