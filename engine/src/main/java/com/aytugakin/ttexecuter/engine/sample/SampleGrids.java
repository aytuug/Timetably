package com.aytugakin.ttexecuter.engine.sample;

import com.aytugakin.ttexecuter.engine.domain.TimeGrid;
import com.aytugakin.ttexecuter.engine.domain.Timeslot;
import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

final class SampleGrids {

    private SampleGrids() {}

    /** Monday to Friday from 09:00: 50-minute periods, 10-minute breaks, an hour for lunch. */
    static TimeGrid weekdays(int periodsPerDay, int periodsBeforeLunch) {
        List<TimeGrid.Period> periods = new ArrayList<>();
        for (int i = 0; i < periodsPerDay; i++) {
            LocalTime start = LocalTime.of(9 + i + (i >= periodsBeforeLunch ? 1 : 0), 0);
            periods.add(new TimeGrid.Period(start, start.plusMinutes(50)));
        }
        List<DayOfWeek> days = List.of(DayOfWeek.MONDAY, DayOfWeek.TUESDAY, DayOfWeek.WEDNESDAY,
                DayOfWeek.THURSDAY, DayOfWeek.FRIDAY);
        return new TimeGrid(days, periods, Set.of(periodsBeforeLunch - 1));
    }

    static Set<Timeslot> periods(DayOfWeek day, int from, int toExclusive) {
        return IntStream.range(from, toExclusive).mapToObj(p -> new Timeslot(day, p)).collect(Collectors.toSet());
    }
}
