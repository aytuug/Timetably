package com.aytugakin.ttexecuter.engine.domain;

/**
 * Students who attend exactly the same lessons, so they can be scheduled as one unit.
 * No student belongs to two groups. In a school this is a class (or half of one when it splits for
 * electives); in a university it is derived from enrolments.
 */
public record StudentGroup(String id, String name, int size) {}
