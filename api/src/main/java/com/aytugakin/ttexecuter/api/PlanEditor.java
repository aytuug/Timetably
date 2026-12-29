package com.aytugakin.ttexecuter.api;

import com.aytugakin.ttexecuter.api.Plan.Placement;
import com.aytugakin.ttexecuter.api.Plan.Score;
import com.aytugakin.ttexecuter.engine.domain.ImpossibleLessonException;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.solver.TimetableSolver;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/** Changes made by hand. The timetable is scored again after each, so what they break shows at once. */
@Component
class PlanEditor {

    private final PlanStore store;

    PlanEditor(PlanStore store) {
        this.store = store;
    }

    /**
     * Keeps the timetable as long as every lesson still has a place in it, and drops it otherwise.
     *
     * @return false when the plan is being solved or was changed meanwhile
     */
    boolean replaceInput(Plan plan, PlanInput input) {
        if (plan.placements() != null && everyLessonHasAPlace(plan.placements(), input)) {
            try {
                return save(plan, input, plan.placements());
            } catch (ImpossibleLessonException e) {
                // The new input cannot be solved at all; it may still be saved as a draft.
            }
        }
        return store.update(plan, input, null, null);
    }

    /** Puts one lesson somewhere else. Pinned, it also stays there when the plan is solved again. */
    boolean move(Plan plan, PlanInput.Pin place, boolean pinned) {
        PlanInput input = pinned ? plan.input().withPin(place) : plan.input().withoutPin(place.lessonId());
        List<Placement> placements = plan.placements().stream()
                .map(old -> old.lessonId().equals(place.lessonId())
                        ? new Placement(place.lessonId(), place.day(), place.period(), place.roomId()) : old)
                .toList();
        return save(plan, input, placements);
    }

    private boolean save(Plan plan, PlanInput input, List<Placement> placements) {
        Timetable timetable = Plan.timetable(input, placements);
        var score = TimetableSolver.score(timetable);
        return store.update(plan, input, Placement.of(timetable), new Score(score.hardScore(), score.softScore()));
    }

    private static boolean everyLessonHasAPlace(List<Placement> placements, PlanInput input) {
        Set<String> rooms = input.rooms().stream().map(PlanInput.RoomInput::id).collect(Collectors.toSet());
        Set<String> placed = placements.stream()
                .filter(p -> rooms.contains(p.roomId()) && input.grid().days().contains(p.day())
                        && p.period() < input.grid().periods().size())
                .map(Placement::lessonId).collect(Collectors.toSet());
        return !input.sections().isEmpty() && input.sections().stream().allMatch(section -> {
            for (int i = 1; i <= section.meetings().size(); i++) {
                if (!placed.contains(section.id() + "#" + i)) {
                    return false;
                }
            }
            return true;
        });
    }
}
