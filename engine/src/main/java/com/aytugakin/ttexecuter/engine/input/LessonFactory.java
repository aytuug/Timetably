package com.aytugakin.ttexecuter.engine.input;

import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.Section;
import com.aytugakin.ttexecuter.engine.domain.StudentGroup;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.stream.Collectors;

/** Turns either kind of institution's input into the lessons the solver places. */
public final class LessonFactory {

    private LessonFactory() {}

    /** School style: we already know which groups attend each section. */
    public static List<Lesson> fromGroups(Collection<Section> sections, Map<String, List<StudentGroup>> groupsBySection) {
        requireKnownSections(sections, groupsBySection.keySet());
        List<Lesson> lessons = new ArrayList<>();
        for (Section section : sections) {
            List<StudentGroup> groups = groupsBySection.getOrDefault(section.id(), List.of());
            for (int i = 0; i < section.meetings().size(); i++) {
                lessons.add(new Lesson(section.id() + "#" + (i + 1), section, section.meetings().get(i), groups));
            }
        }
        return lessons;
    }

    /** University style: students with an identical set of sections are merged into one group. */
    public static List<Lesson> fromEnrollments(Collection<Section> sections, Collection<Enrollment> enrollments) {
        requireKnownSections(sections, enrollments.stream().map(Enrollment::sectionId).collect(Collectors.toSet()));

        Map<String, Set<String>> sectionsByStudent = new TreeMap<>();
        for (Enrollment enrollment : enrollments) {
            sectionsByStudent.computeIfAbsent(enrollment.studentId(), _ -> new TreeSet<>()).add(enrollment.sectionId());
        }
        Map<Set<String>, Integer> studentsByCombination = new LinkedHashMap<>();
        sectionsByStudent.values().forEach(combination -> studentsByCombination.merge(combination, 1, Integer::sum));

        Map<String, List<StudentGroup>> groupsBySection = new LinkedHashMap<>();
        int number = 1;
        for (var entry : studentsByCombination.entrySet()) {
            StudentGroup group = new StudentGroup("G" + number, "Grup " + number, entry.getValue());
            number++;
            entry.getKey().forEach(id -> groupsBySection.computeIfAbsent(id, _ -> new ArrayList<>()).add(group));
        }
        return fromGroups(sections, groupsBySection);
    }

    private static void requireKnownSections(Collection<Section> sections, Set<String> referenced) {
        Set<String> unknown = new HashSet<>(referenced);
        sections.forEach(section -> unknown.remove(section.id()));
        if (!unknown.isEmpty()) {
            throw new IllegalArgumentException("Unknown sections: " + new TreeSet<>(unknown));
        }
    }
}
