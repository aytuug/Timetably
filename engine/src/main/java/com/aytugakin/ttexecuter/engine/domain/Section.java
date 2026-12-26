package com.aytugakin.ttexecuter.engine.domain;

import java.util.List;

/**
 * One offering of a course by one teacher, e.g. "MATH101 section 2" or "9-A Physics".
 *
 * @param meetings      length in periods of each weekly meeting; [2, 1] is three hours split in two
 * @param preferredRoom usually a class's home room; may be null
 */
public record Section(String id, String name, Teacher teacher, List<Integer> meetings,
                      RoomType roomType, Room preferredRoom) {

    public Section {
        meetings = List.copyOf(meetings);
    }

    public Section(String id, String name, Teacher teacher, List<Integer> meetings, RoomType roomType) {
        this(id, name, teacher, meetings, roomType, null);
    }
}
