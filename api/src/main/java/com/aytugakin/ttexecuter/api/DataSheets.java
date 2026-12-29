package com.aytugakin.ttexecuter.api;

import com.aytugakin.ttexecuter.engine.domain.RoomType;
import java.text.Normalizer;
import java.time.DayOfWeek;
import java.time.format.TextStyle;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** The names used in data workbooks, shared by the one who writes them and the one who reads them. */
final class DataSheets {

    static final Locale TURKISH = Locale.of("tr");

    static final String GENERAL = "Genel";
    static final String PLAN_NAME = "Plan adı";
    static final String DAYS = "Ders günleri";

    static final String PERIODS = "Saatler";
    static final String START = "Başlangıç";
    static final String END = "Bitiş";
    static final String BREAK_AFTER = "Sonrasında uzun ara";
    static final String YES = "Evet";

    static final String TEACHERS = "Öğretmenler";
    static final String ROOMS = "Mekânlar";
    static final String GROUPS = "Gruplar";
    static final String SECTIONS = "Dersler";
    static final String ENROLLMENTS = "Öğrenci kayıtları";

    static final String NAME = "Ad";
    static final String UNAVAILABLE = "Gelemediği saatler";
    static final String TYPE = "Tür";
    static final String CAPACITY = "Kapasite";
    static final String SIZE = "Öğrenci sayısı";
    static final String TEACHER = "Öğretmen";
    static final String MEETINGS = "Haftalık saatler";
    static final String ROOM_TYPE = "Mekân türü";
    static final String PREFERRED_ROOM = "Tercih edilen mekân";
    static final String STUDENT = "Öğrenci no";
    static final String SECTION = "Ders";

    static final Map<RoomType, String> ROOM_TYPES = Map.of(
            RoomType.CLASSROOM, "Derslik",
            RoomType.COMPUTER_LAB, "Bilgisayar laboratuvarı",
            RoomType.SCIENCE_LAB, "Fen laboratuvarı",
            RoomType.SPORTS_HALL, "Spor salonu",
            RoomType.ART_ROOM, "Resim atölyesi",
            RoomType.MUSIC_ROOM, "Müzik odası");

    static final Map<String, List<String>> COLUMNS = Map.of(
            PERIODS, List.of(START, END, BREAK_AFTER),
            TEACHERS, List.of(NAME, UNAVAILABLE),
            ROOMS, List.of(NAME, TYPE, CAPACITY),
            GROUPS, List.of(NAME, SIZE),
            SECTIONS, List.of(NAME, TEACHER, MEETINGS, ROOM_TYPE, PREFERRED_ROOM, GROUPS),
            ENROLLMENTS, List.of(STUDENT, SECTION));

    private DataSheets() {}

    static String dayName(DayOfWeek day) {
        return day.getDisplayName(TextStyle.FULL, TURKISH);
    }

    /** People do not type names the same way twice: ignores case and extra spaces. */
    static String key(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFC).strip().replaceAll("[\\s\\u00a0]+", " ").toLowerCase(TURKISH);
    }
}
