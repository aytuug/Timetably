package com.aytugakin.ttexecuter.engine.domain;

import java.time.DayOfWeek;

/** One teaching period on one day. {@code period} is the zero-based index within that day. */
public record Timeslot(DayOfWeek day, int period) {}
