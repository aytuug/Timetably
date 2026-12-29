package com.aytugakin.ttexecuter.engine.genetic;

import ai.timefold.solver.core.api.domain.solution.ConstraintWeightOverrides;
import ai.timefold.solver.core.api.score.HardSoftScore;
import com.aytugakin.ttexecuter.engine.domain.Lesson;
import com.aytugakin.ttexecuter.engine.domain.Room;
import com.aytugakin.ttexecuter.engine.domain.StudentGroup;
import com.aytugakin.ttexecuter.engine.domain.Timeslot;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.solver.TimetableConstraints;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.random.RandomGenerator;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * The problem as plain arrays, because a genetic algorithm scores a great many timetables.
 * Applies the same rules and weights as {@link TimetableConstraints}; a test keeps the two in agreement.
 *
 * <p>A chromosome has two genes per lesson: gene {@code 2i} picks one of lesson i's possible starts and gene
 * {@code 2i + 1} one of its possible rooms. A cost is a single number with the hard part in the upper 32 bits,
 * so comparing costs compares the hard part first.
 */
final class Placements {

    private static final int HARD_SHIFT = 32;

    private final List<Lesson> lessons;
    private final Timeslot[][] starts;
    private final Room[][] rooms;
    private final int days;

    private final int[][] startDay;
    private final long[][] startMask;
    private final long[][] startCost;
    private final int[][] roomId;
    private final long[][] roomCost;

    /** Cost of lessons i and j overlapping in time, apart from the room; and of being on the same day. */
    private final long[][] overlapCost;
    private final long[][] sameDayCost;
    private final long roomConflict;

    /** Teachers and student groups alike: whoever would sit idle in a gap. */
    private final int[][] attendeesOf;
    private final int[][] lessonsOf;
    private final long[] gapCost;

    Placements(Timetable problem) {
        Function<String, Long> weight = name -> pack(problem.getWeights(), name);
        lessons = problem.getLessons();
        int n = lessons.size();
        starts = new Timeslot[n][];
        rooms = new Room[n][];
        startDay = new int[n][];
        startMask = new long[n][];
        startCost = new long[n][];
        roomId = new int[n][];
        roomCost = new long[n][];
        overlapCost = new long[n][n];
        sameDayCost = new long[n][n];
        roomConflict = weight.apply(TimetableConstraints.ROOM_CONFLICT);
        days = problem.getGrid().days().size();

        Map<Room, Integer> roomIds = index(problem.getRooms());
        for (int i = 0; i < n; i++) {
            Lesson lesson = lessons.get(i);
            lesson.acceptCurrentPlace();
            starts[i] = lesson.isPinned() ? new Timeslot[] {lesson.getStart()}
                    : lesson.getPossibleStarts().toArray(Timeslot[]::new);
            rooms[i] = lesson.isPinned() ? new Room[] {lesson.getRoom()}
                    : lesson.getPossibleRooms().toArray(Room[]::new);

            startDay[i] = new int[starts[i].length];
            startMask[i] = new long[starts[i].length];
            startCost[i] = new long[starts[i].length];
            for (int s = 0; s < starts[i].length; s++) {
                Timeslot start = starts[i][s];
                startDay[i][s] = problem.getGrid().days().indexOf(start.day());
                startMask[i][s] = ((1L << lesson.getDuration()) - 1) << start.period();
                long unavailable = IntStream.range(0, lesson.getDuration())
                        .filter(p -> lesson.getTeacher().unavailable()
                                .contains(new Timeslot(start.day(), start.period() + p)))
                        .count();
                startCost[i][s] = unavailable * weight.apply(TimetableConstraints.TEACHER_UNAVAILABLE)
                        + (problem.getGrid().fits(start, lesson.getDuration()) ? 0
                                : weight.apply(TimetableConstraints.BLOCK_FITS_DAY));
            }
            roomId[i] = new int[rooms[i].length];
            roomCost[i] = new long[rooms[i].length];
            for (int r = 0; r < rooms[i].length; r++) {
                Room room = rooms[i][r];
                Room preferred = lesson.getSection().preferredRoom();
                roomId[i][r] = roomIds.get(room);
                roomCost[i][r] = (lesson.getStudentCount() <= room.capacity() ? 0
                                : weight.apply(TimetableConstraints.ROOM_CAPACITY))
                        + (room.type() == lesson.getSection().roomType() ? 0
                                : weight.apply(TimetableConstraints.ROOM_TYPE))
                        + (preferred == null || preferred.equals(room) ? 0
                                : weight.apply(TimetableConstraints.PREFERRED_ROOM));
            }
            for (int j = 0; j < i; j++) {
                Lesson other = lessons.get(j);
                long overlap = 0;
                if (lesson.getTeacherId().equals(other.getTeacherId())) {
                    overlap += weight.apply(TimetableConstraints.TEACHER_CONFLICT);
                }
                if (lesson.getGroups().stream().anyMatch(other.getGroups()::contains)) {
                    overlap += weight.apply(TimetableConstraints.GROUP_CONFLICT);
                }
                overlapCost[i][j] = overlapCost[j][i] = overlap;
                sameDayCost[i][j] = sameDayCost[j][i] = lesson.getSectionId().equals(other.getSectionId())
                        ? weight.apply(TimetableConstraints.SAME_SECTION_SAME_DAY) : 0;
            }
        }

        List<String> teachers = lessons.stream().map(Lesson::getTeacherId).distinct().toList();
        List<StudentGroup> groups = lessons.stream().flatMap(l -> l.getGroups().stream()).distinct().toList();
        Map<String, Integer> teacherIds = index(teachers);
        Map<StudentGroup, Integer> groupIds = index(groups);
        gapCost = new long[teachers.size() + groups.size()];
        List<List<Integer>> attended = new ArrayList<>();
        for (int a = 0; a < gapCost.length; a++) {
            attended.add(new ArrayList<>());
            gapCost[a] = a < teachers.size() ? weight.apply(TimetableConstraints.TEACHER_GAPS)
                    : weight.apply(TimetableConstraints.GROUP_GAPS) * groups.get(a - teachers.size()).size();
        }
        attendeesOf = new int[n][];
        for (int i = 0; i < n; i++) {
            attendeesOf[i] = IntStream.concat(IntStream.of(teacherIds.get(lessons.get(i).getTeacherId())),
                    lessons.get(i).getGroups().stream().mapToInt(g -> teachers.size() + groupIds.get(g))).toArray();
            for (int attendee : attendeesOf[i]) {
                attended.get(attendee).add(i);
            }
        }
        lessonsOf = attended.stream().map(list -> list.stream().mapToInt(Integer::intValue).toArray())
                .toArray(int[][]::new);
    }

    int lessonCount() {
        return lessons.size();
    }

    int[] random(RandomGenerator random) {
        int[] genes = new int[2 * lessons.size()];
        for (int gene = 0; gene < genes.length; gene++) {
            genes[gene] = randomValue(gene, random);
        }
        return genes;
    }

    int randomValue(int gene, RandomGenerator random) {
        return random.nextInt(gene % 2 == 0 ? starts[gene / 2].length : rooms[gene / 2].length);
    }

    /** The gene value that puts lesson {@code i} where lesson {@code j} starts, or -1 if it may not go there. */
    int startOfOther(int[] genes, int i, int j) {
        Timeslot wanted = starts[j][genes[2 * j]];
        for (int s = 0; s < starts[i].length; s++) {
            if (starts[i][s].equals(wanted)) {
                return s;
            }
        }
        return -1;
    }

    long cost(int[] genes) {
        long cost = 0;
        for (int i = 0; i < lessons.size(); i++) {
            cost += placeCost(genes, i, i);
        }
        for (int attendee = 0; attendee < gapCost.length; attendee++) {
            for (int day = 0; day < days; day++) {
                cost += gaps(genes, attendee, day);
            }
        }
        return cost;
    }

    /** Moves one lesson and returns how much the total cost changed, without scoring everything again. */
    long move(int[] genes, int i, int newStart, int newRoom) {
        int oldDay = startDay[i][genes[2 * i]];
        int newDay = startDay[i][newStart];
        boolean sameTime = genes[2 * i] == newStart;
        long before = placeCost(genes, i, lessons.size()) + (sameTime ? 0 : gapsAround(genes, i, oldDay, newDay));
        genes[2 * i] = newStart;
        genes[2 * i + 1] = newRoom;
        long after = placeCost(genes, i, lessons.size()) + (sameTime ? 0 : gapsAround(genes, i, oldDay, newDay));
        return after - before;
    }

    /** Lesson i's own cost plus its clashes with lessons 0 to {@code others}. */
    private long placeCost(int[] genes, int i, int others) {
        int start = genes[2 * i];
        int day = startDay[i][start];
        long mask = startMask[i][start];
        int room = roomId[i][genes[2 * i + 1]];
        long cost = startCost[i][start] + roomCost[i][genes[2 * i + 1]];
        for (int j = 0; j < others; j++) {
            int otherStart = genes[2 * j];
            if (j == i || startDay[j][otherStart] != day) {
                continue;
            }
            cost += sameDayCost[i][j];
            if ((startMask[j][otherStart] & mask) != 0) {
                cost += overlapCost[i][j] + (roomId[j][genes[2 * j + 1]] == room ? roomConflict : 0);
            }
        }
        return cost;
    }

    private long gapsAround(int[] genes, int i, int day, int otherDay) {
        long cost = 0;
        for (int attendee : attendeesOf[i]) {
            cost += gaps(genes, attendee, day);
            if (otherDay != day) {
                cost += gaps(genes, attendee, otherDay);
            }
        }
        return cost;
    }

    private long gaps(int[] genes, int attendee, int day) {
        long busy = 0;
        for (int i : lessonsOf[attendee]) {
            int start = genes[2 * i];
            if (startDay[i][start] == day) {
                busy |= startMask[i][start];
            }
        }
        if (busy == 0) {
            return 0;
        }
        int span = Long.SIZE - Long.numberOfLeadingZeros(busy) - Long.numberOfTrailingZeros(busy);
        return gapCost[attendee] * (span - Long.bitCount(busy));
    }

    /** Writes the chosen places into the lessons. */
    void apply(int[] genes) {
        for (int i = 0; i < lessons.size(); i++) {
            lessons.get(i).assign(starts[i][genes[2 * i]], rooms[i][genes[2 * i + 1]]);
        }
    }

    static HardSoftScore toScore(long cost) {
        return HardSoftScore.of(-(cost >> HARD_SHIFT), -(cost & 0xFFFF_FFFFL));
    }

    private static long pack(ConstraintWeightOverrides<HardSoftScore> overrides, String name) {
        HardSoftScore override = overrides.getConstraintWeight(name);
        HardSoftScore weight = override != null ? override : TimetableConstraints.DEFAULT_WEIGHTS.get(name);
        return ((long) weight.hardScore() << HARD_SHIFT) + weight.softScore();
    }

    private static <T> Map<T, Integer> index(List<T> values) {
        return IntStream.range(0, values.size()).boxed().collect(Collectors.toMap(values::get, i -> i));
    }
}
