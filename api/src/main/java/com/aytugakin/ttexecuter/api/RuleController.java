package com.aytugakin.ttexecuter.api;

import com.aytugakin.ttexecuter.engine.solver.TimetableConstraints;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class RuleController {

    /** Every rule with the weight it has unless a plan replaces it. */
    @GetMapping("/api/rules")
    Map<String, PlanInput.Weight> defaults() {
        Map<String, PlanInput.Weight> rules = new TreeMap<>();
        TimetableConstraints.DEFAULT_WEIGHTS.forEach((rule, weight) ->
                rules.put(rule, new PlanInput.Weight(weight.hardScore(), weight.softScore())));
        return rules;
    }
}
