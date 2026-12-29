package com.aytugakin.ttexecuter.engine.genetic;

import com.aytugakin.ttexecuter.engine.domain.Timetable;
import java.time.Duration;
import java.util.Arrays;
import java.util.Comparator;
import java.util.random.RandomGenerator;
import java.util.random.RandomGeneratorFactory;

/**
 * The method of the original graduation project on top of the new model, to measure it against Timefold.
 *
 * @param mutationRate chance of each gene of a child being replaced by a random one
 * @param repairMoves  random moves tried on each child, keeping those that do no harm. Zero gives a classic
 *                     genetic algorithm, more a memetic one: evolution combined with local search
 */
public record GeneticSolver(int populationSize, double mutationRate, double crossoverRate, int elites,
                            int tournamentSize, int repairMoves) {

    public GeneticSolver {
        if (elites < 1 || populationSize <= elites || tournamentSize < 1 || repairMoves < 0) {
            throw new IllegalArgumentException("Need elites >= 1, a population larger than that, a tournament "
                    + "of at least 1 and no negative repair moves");
        }
    }

    /** The operators and parameters of v1. */
    public static GeneticSolver classic() {
        return new GeneticSolver(100, 0.01, 0.9, 2, 5, 0);
    }

    /** Few individuals, each improved a lot: the best of the settings tried on the samples. */
    public static GeneticSolver memetic() {
        return new GeneticSolver(10, 0.01, 0.9, 2, 3, 100_000);
    }

    /** Shows what crossover contributes: the same algorithm with mutation and repair only. */
    public static GeneticSolver memeticWithoutCrossover() {
        return new GeneticSolver(10, 0.01, 0, 2, 3, 100_000);
    }

    private record Individual(int[] genes, long cost) {}

    /** Uses the whole time limit. The result may be infeasible: check it. Leaves {@code problem} unchanged. */
    public Timetable solve(Timetable problem, Duration limit, long seed) {
        long deadline = System.nanoTime() + limit.toNanos();
        Timetable result = problem.copy();
        Placements placements = new Placements(result);
        RandomGenerator random = RandomGeneratorFactory.of("Xoshiro256PlusPlus").create(seed);

        Individual[] population = new Individual[populationSize];
        for (int i = 0; i < populationSize; i++) {
            population[i] = develop(placements, placements.random(random), random, deadline);
        }
        sort(population);
        while (System.nanoTime() < deadline) {
            Individual[] next = Arrays.copyOf(population, populationSize);
            for (int i = elites; i < populationSize && System.nanoTime() < deadline; i++) {
                int[] child = population[i].genes().clone();
                if (random.nextDouble() < crossoverRate) {
                    crossOver(child, select(population, random).genes(), random);
                }
                mutate(placements, child, random);
                next[i] = develop(placements, child, random, deadline);
            }
            population = next;
            sort(population);
        }
        placements.apply(population[0].genes());
        result.setScore(Placements.toScore(population[0].cost()));
        return result;
    }

    private static void sort(Individual[] population) {
        Arrays.sort(population, Comparator.comparingLong(Individual::cost));
    }

    /** The population is sorted, so the lowest index wins the tournament. */
    private Individual select(Individual[] population, RandomGenerator random) {
        int best = populationSize;
        for (int i = 0; i < tournamentSize; i++) {
            best = Math.min(best, random.nextInt(populationSize));
        }
        return population[best];
    }

    /** Uniform: each lesson keeps its place or takes the other parent's. */
    private static void crossOver(int[] child, int[] other, RandomGenerator random) {
        for (int gene = 0; gene < child.length; gene += 2) {
            if (random.nextBoolean()) {
                child[gene] = other[gene];
                child[gene + 1] = other[gene + 1];
            }
        }
    }

    private void mutate(Placements placements, int[] genes, RandomGenerator random) {
        for (int gene = 0; gene < genes.length; gene++) {
            if (random.nextDouble() < mutationRate) {
                genes[gene] = placements.randomValue(gene, random);
            }
        }
    }

    private Individual develop(Placements placements, int[] genes, RandomGenerator random, long deadline) {
        long cost = placements.cost(genes);
        for (int move = 0; move < repairMoves; move++) {
            if (move % 256 == 0 && System.nanoTime() >= deadline) {
                break;
            }
            cost += random.nextBoolean() ? tryMove(placements, genes, random) : trySwap(placements, genes, random);
        }
        return new Individual(genes, cost);
    }

    /** Gives one lesson another time or another room. Returns the change in cost, zero if undone. */
    private static long tryMove(Placements placements, int[] genes, RandomGenerator random) {
        int gene = random.nextInt(genes.length);
        int lesson = gene / 2;
        int oldStart = genes[2 * lesson];
        int oldRoom = genes[2 * lesson + 1];
        int value = placements.randomValue(gene, random);
        long change = placements.move(genes, lesson, gene % 2 == 0 ? value : oldStart, gene % 2 == 0 ? oldRoom : value);
        if (change <= 0) {
            return change;
        }
        genes[2 * lesson] = oldStart;
        genes[2 * lesson + 1] = oldRoom;
        return 0;
    }

    /** Exchanges two lessons' times, the only way to rearrange a week without free periods. */
    private static long trySwap(Placements placements, int[] genes, RandomGenerator random) {
        int a = random.nextInt(placements.lessonCount());
        int b = random.nextInt(placements.lessonCount());
        int startOfA = placements.startOfOther(genes, a, b);
        int startOfB = placements.startOfOther(genes, b, a);
        if (a == b || startOfA < 0 || startOfB < 0) {
            return 0;
        }
        int oldA = genes[2 * a];
        int oldB = genes[2 * b];
        long change = placements.move(genes, a, startOfA, genes[2 * a + 1])
                + placements.move(genes, b, startOfB, genes[2 * b + 1]);
        if (change <= 0) {
            return change;
        }
        genes[2 * a] = oldA;
        genes[2 * b] = oldB;
        return 0;
    }
}
