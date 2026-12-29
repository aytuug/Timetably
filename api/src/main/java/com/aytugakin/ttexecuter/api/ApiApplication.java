package com.aytugakin.ttexecuter.api;

import ai.timefold.solver.core.api.solver.SolverManager;
import com.aytugakin.ttexecuter.engine.domain.Timetable;
import com.aytugakin.ttexecuter.engine.solver.TimetableSolver;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
public class ApiApplication {

    public static void main(String[] args) {
        SpringApplication.run(ApiApplication.class, args);
    }

    @Bean
    SolverManager<Timetable> solverManager(@Value("${ttexecuter.parallel-solvers}") int parallelSolvers) {
        return TimetableSolver.manager(parallelSolvers);
    }
}
