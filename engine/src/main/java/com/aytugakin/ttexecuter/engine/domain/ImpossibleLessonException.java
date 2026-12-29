package com.aytugakin.ttexecuter.engine.domain;

/** Some lesson cannot go anywhere, whatever the solver does; the input has to change. */
public class ImpossibleLessonException extends IllegalArgumentException {

    public enum Reason { NO_TIME, NO_ROOM }

    private final Reason reason;
    private final transient Lesson lesson;

    ImpossibleLessonException(Reason reason, Lesson lesson, String message) {
        super(message);
        this.reason = reason;
        this.lesson = lesson;
    }

    public Reason getReason() { return reason; }
    public Lesson getLesson() { return lesson; }
}
