package com.aytugakin.ttexecuter.engine.domain;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;

/**
 * The institution's weekly grid.
 *
 * @param breakAfter zero-based periods followed by a long break (e.g. lunch) that a block may not span
 */
public record TimeGrid(List<DayOfWeek> days, List<Period> periods, Set<Integer> breakAfter) {

    public record Period(LocalTime start, LocalTime end) {}

    public TimeGrid {
        days = List.copyOf(days);
        periods = List.copyOf(periods);
        breakAfter = Set.copyOf(breakAfter);
        if (periods.size() > Long.SIZE - 1) {
            throw new IllegalArgumentException("Too many periods per day: " + periods.size());
        }
    }

    public List<Timeslot> slots() {
        return days.stream()
                .flatMap(day -> java.util.stream.IntStream.range(0, periods.size())
                        .mapToObj(period -> new Timeslot(day, period)))
                .toList();
    }

    /** Whether a block fits in the day without running past its end or across a long break. */
    public boolean fits(Timeslot start, int duration) {
        int end = start.period() + duration;
        if (end > periods.size()) {
            return false;
        }
        for (int period = start.period(); period < end - 1; period++) {
            if (breakAfter.contains(period)) {
                return false;
            }
        }
        return true;
    }
}
