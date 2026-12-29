package com.aytugakin.ttexecuter.api;

import com.aytugakin.ttexecuter.engine.domain.StudentGroup;
import com.aytugakin.ttexecuter.engine.domain.TimeGrid;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.solver.TimetableAudit;
import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.List;

/** @param valid whether no hard rule is broken; {@code violations} says which ones are, except gaps */
record TimetableView(boolean valid, Plan.Score score, List<TimetableAudit.Violation> violations, List<LessonView> lessons) {

    /** @param end null when the lesson was pinned so late that it runs past the end of the day */
    record LessonView(String id, String sectionId, String name, String teacherId, List<String> groupIds, String roomId,
                      DayOfWeek day, int period, int duration, LocalTime start, LocalTime end, boolean pinned) {}

    static TimetableView of(Plan plan) {
        Timetable timetable = plan.timetable();
        List<TimeGrid.Period> periods = timetable.getGrid().periods();
        return new TimetableView(plan.summary().score().hard() == 0, plan.summary().score(),
                TimetableAudit.check(timetable),
                timetable.getLessons().stream().map(l -> new LessonView(l.getId(), l.getSectionId(),
                        l.getSection().name(), l.getTeacherId(), l.getGroups().stream().map(StudentGroup::id).toList(),
                        l.getRoom().id(), l.getDay(), l.getFirstPeriod(), l.getDuration(),
                        periods.get(l.getFirstPeriod()).start(),
                        l.getEndPeriod() > periods.size() ? null : periods.get(l.getEndPeriod() - 1).end(),
                        l.isPinned())).toList());
    }
}
