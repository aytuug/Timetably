package com.aytugakin.ttexecuter.engine.domain;

import java.util.Set;

public record Teacher(String id, String name, Set<Timeslot> unavailable) {

    public Teacher {
        unavailable = Set.copyOf(unavailable);
    }

    public Teacher(String id, String name) {
        this(id, name, Set.of());
    }
}
