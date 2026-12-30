import { useEffect, type ReactNode } from 'react'
import { Footer } from './About'
import { t } from './language'

const B = ({ children }: { children: ReactNode }) => <strong>{children}</strong>

/** The names of buttons and tabs are the ones on the screen; change them here as well. */
const CHAPTERS: { id: string; title: string; body: ReactNode }[] = [
  {
    id: 'start',
    title: t('1. Önce bir dene', '1. Try it first'),
    body: t(
      <>
        <p>Kendi verilerini girmeden önce örnekle birkaç dakika oyna:</p>
        <ol>
          <li>Ana sayfada <B>örnek lise</B>’ye tıkla.</li>
          <li><B>Program oluştur</B>’a bas ve sürenin dolmasını bekle.</li>
          <li>Bir derse tıkla ya da onu sürükle. Taşıdığın ders sabitlenir, bozulan kurallar hemen görünür.</li>
          <li><B>Az değiştirerek iyileştir</B> kalan dersleri buna uydurur.</li>
        </ol>
        <p className="tip">Beğenmediğin her adımı <B>Geri al</B> ile geri alabilirsin.</p>
      </>,
      <>
        <p>Before you enter your own data, play with a sample for a few minutes:</p>
        <ol>
          <li>Click <B>sample high school</B> on the home page.</li>
          <li>Press <B>Create timetable</B> and wait until the time is up.</li>
          <li>Click a lesson or drag it. A lesson you move is pinned, and broken rules show at once.</li>
          <li><B>Improve with few changes</B> fits the other lessons around it.</li>
        </ol>
        <p className="tip"><B>Undo</B> takes back any step you do not like.</p>
      </>,
    ),
  },
  {
    id: 'data',
    title: t('2. Verilerini gir', '2. Enter your data'),
    body: t(
      <>
        <p>Ana sayfada <B>Yeni plan</B>’a bas. <B>Veriler</B> sekmesindeki bölümleri sırayla doldur:</p>
        <ul>
          <li><B>Genel:</B> okulun adı, ders günleri ve saatleri, öğle arası, günlük sınırlar.</li>
          <li><B>Öğretmenler:</B> adı, gelemediği saatler, istersen günlük sınırı ve boş günü.</li>
          <li><B>Mekânlar:</B> türü ve kaç kişilik olduğu.</li>
          <li><B>Gruplar:</B> derslere birlikte giren öğrenciler ve sayıları. Bazı derslerde ikiye bölünen sınıfı iki grup olarak yaz.</li>
          <li><B>Dersler:</B> öğretmeni, giren gruplar ve haftalık saati. <B>2, 1</B> yazarsan ders bir gün iki saat, başka bir gün bir saat olur.</li>
          <li><B>Kurallar:</B> dersler arasındaki özel koşullar. İstersen <B>Cümleyle yaz</B> bölümünde düz cümleyle de yazabilirsin.</li>
        </ul>
        <p className="tip">Listelerin Excel’deyse daha hızlısı var: ana sayfadan <B>Excel şablonunu indir</B>, doldur, <B>Excel’den al</B> ile yükle. Hata varsa satırıyla söyler.</p>
      </>,
      <>
        <p>Press <B>New plan</B> on the home page, then fill in the parts of the <B>Data</B> tab in order:</p>
        <ul>
          <li><B>General:</B> name of the school, days and hours, lunch break, daily limits.</li>
          <li><B>Teachers:</B> name, hours when they cannot come and, if you like, a daily limit and days off.</li>
          <li><B>Rooms:</B> their type and how many people fit in.</li>
          <li><B>Groups:</B> students who attend lessons together, and how many they are. Enter a class that is split for some lessons as two groups.</li>
          <li><B>Lessons:</B> the teacher, the groups and the weekly hours. <B>2, 1</B> means two hours on one day and one hour on another.</li>
          <li><B>Rules:</B> special conditions between lessons. You can also write them as plain sentences under <B>In sentences</B>.</li>
        </ul>
        <p className="tip">If you have lists in Excel, this is faster: <B>Download the Excel template</B> on the home page, fill it in and load it with <B>Import from Excel</B>. Mistakes are listed with their row.</p>
      </>,
    ),
  },
  {
    id: 'timetable',
    title: t('3. Ders programını oluştur', '3. Create the timetable'),
    body: t(
      <>
        <ol>
          <li><B>Program</B> sekmesinde <B>Program oluştur</B>’a bas. Büyük ya da sıkışık okullarda süreyi 2 veya 10 dakikaya çıkar.</li>
          <li>Grup, öğretmen ya da mekân seçip haftayı incele.</li>
          <li>Kural ihlali yazıyorsa <B>Az değiştirerek iyileştir</B>’i dene. Veriler çözüme izin vermiyorsa nedeni sayfanın üstünde yazar.</li>
          <li><B>Alternatifler</B> ile başka programlar üret, karşılaştır, birini aç.</li>
        </ol>
        <p className="tip"><B>Baştan oluştur</B> sabitlediklerin dışında her şeyi değiştirir. Duyurduğun bir programda <B>Az değiştirerek iyileştir</B>’i kullan.</p>
      </>,
      <>
        <ol>
          <li>Press <B>Create timetable</B> on the <B>Timetable</B> tab. Allow 2 or 10 minutes for large or crowded schools.</li>
          <li>Choose a group, teacher or room and look at the week.</li>
          <li>If broken rules are listed, try <B>Improve with few changes</B>. If the data rules out a solution, the reason is given at the top of the page.</li>
          <li>Use <B>Alternatives</B> to make other timetables, compare them and open one.</li>
        </ol>
        <p className="tip"><B>Start afresh</B> changes everything except what is pinned. Once a timetable is announced, use <B>Improve with few changes</B>.</p>
      </>,
    ),
  },
  {
    id: 'exams',
    title: t('4. Sınavları planla', '4. Plan the exams'),
    body: t(
      <>
        <ol>
          <li><B>Sınavlar</B> sekmesinde <B>Sınav programına başla</B>’ya bas.</li>
          <li><B>Tarih ve salonlar:</B> günleri, oturumları, salonları ve gözetmen sayısını seç.</li>
          <li><B>Sınav listesi:</B> sınavı olmayan dersleri sil. <B>Şubelere ortak sınav yap</B> paralel sınıfları birleştirir. Süresi oturumdan farklı olan sınava dakikasını yaz.</li>
          <li><B>Sınav programı oluştur</B>’a bas. Takvimde bir sınava tıklayınca saatini, salonunu ve gözetmenini değiştirebilirsin.</li>
          <li><B>Oturma planı:</B> kapı ve öğrenci listelerini yazdır. İstersen önce öğrenci isimlerini yapıştır.</li>
        </ol>
        <p className="tip">Oturma planını en son yazdır: takvim, salon ya da öğrenci listesi değişirse yerler de değişir.</p>
      </>,
      <>
        <ol>
          <li>Press <B>Begin an exam timetable</B> on the <B>Exams</B> tab.</li>
          <li><B>Dates and rooms:</B> choose days, sessions, rooms and the number of invigilators.</li>
          <li><B>List of exams:</B> delete lessons without an exam. <B>Share exams between parallel classes</B> combines them. Enter the minutes of exams that differ from their session.</li>
          <li>Press <B>Create exam timetable</B>. Click an exam in the calendar to change its time, rooms and invigilators.</li>
          <li><B>Seating:</B> print the lists for doors and students. You can paste the names of the students first.</li>
        </ol>
        <p className="tip">Print the seating last: the seats change if the calendar, the rooms or the list of students do.</p>
      </>,
    ),
  },
  {
    id: 'manage',
    title: t('5. Günlük işler', '5. Day by day'),
    body: t(
      <>
        <p><B>Yönetim</B> sekmesi program kullanılmaya başlayınca işe yarar:</p>
        <ul>
          <li><B>Boş dersler:</B> günü ve gelemeyen öğretmeni seç, <B>Boş dersleri dağıt</B>’a bas. Öğretmen günün yalnızca bir kısmında yoksa geldiği saatlerin işaretini kaldır.</li>
          <li><B>Nöbet:</B> yerleri yaz, <B>Nöbetleri dağıt</B>’a bas. O günün nöbetçileri boş derslerde ilk seçilenlerdir, bu yüzden nöbeti önce ayarla.</li>
          <li><B>Özet:</B> hangi mekân ne kadar dolu, kimin kaç saati var, hangi saatler sıkışık.</li>
        </ul>
      </>,
      <>
        <p>The <B>Manage</B> tab is for the time when the timetable is in use:</p>
        <ul>
          <li><B>Absences:</B> choose the day and who is away, then press <B>Find substitutes</B>. If someone is away for part of the day only, untick the hours they are there.</li>
          <li><B>Supervision:</B> enter the places and press <B>Hand out turns</B>. Teachers on supervision are the first choice as substitutes, so set this up first.</li>
          <li><B>Summary:</B> how full the rooms are, how many hours everybody has, which hours are crowded.</li>
        </ul>
      </>,
    ),
  },
  {
    id: 'share',
    title: t('6. Paylaş ve yedekle', '6. Share and back up'),
    body: t(
      <>
        <ul>
          <li><B>Excel indir:</B> bütün liste, ayrıca her grup, öğretmen ve mekân için sayfa.</li>
          <li><B>Yazdır / PDF:</B> açılan pencerede yazıcı yerine “PDF olarak kaydet”i seçersen dosya olur.</li>
          <li><B>Takvime ekle:</B> telefon ve bilgisayar takvimleri için dosya.</li>
          <li><B>Yedek indir:</B> planın tamamı tek dosyada. Başka bir bilgisayarda ana sayfadaki <B>Yedekten aç</B> ile açılır.</li>
        </ul>
        <p className="tip">Planların yalnızca bu tarayıcıda durur. Site verilerini silersen onlar da silinir; önemli bir değişiklikten sonra yedek al.</p>
      </>,
      <>
        <ul>
          <li><B>Download Excel:</B> the whole list, and pages for every group, teacher and room.</li>
          <li><B>Print / PDF:</B> choose “Save as PDF” instead of a printer to get a file.</li>
          <li><B>Add to calendar:</B> files for the calendars of phones and computers.</li>
          <li><B>Download backup:</B> the complete plan in one file. Open it on another computer with <B>Open a backup</B> on the home page.</li>
        </ul>
        <p className="tip">Your plans are in this browser only. Clearing its site data deletes them, so make a backup after important changes.</p>
      </>,
    ),
  },
  {
    id: 'questions',
    title: t('Sık sorulanlar', 'Questions'),
    body: t(
      <>
        <h3>Verilerimi kim görüyor?</h3>
        <p>Kimse. Hiçbir şey bir sunucuya gönderilmez, üyelik de yoktur.</p>
        <h3>Kural ihlali bir türlü bitmiyor, ne yapayım?</h3>
        <p>Süreyi uzat. Yetmezse <B>Program</B> sekmesindeki en sıkışık yerler listesine bak: öğretmenin gelemediği saatleri azaltmak ya da uygun bir mekân eklemek çoğu zaman yeter.</p>
        <h3>Telefondan kullanabilir miyim?</h3>
        <p>Evet. Ama telefondaki ve bilgisayardaki planlar ayrıdır; birinden diğerine yedek dosyasıyla taşınır.</p>
        <h3>Ücretli mi?</h3>
        <p>Hayır. Ücretsiz ve açık kaynaktır.</p>
      </>,
      <>
        <h3>Who sees my data?</h3>
        <p>Nobody. Nothing is sent to a server, and there are no accounts.</p>
        <h3>Some rules stay broken. What can I do?</h3>
        <p>Allow more time. If that is not enough, look at the tightest spots listed on the <B>Timetable</B> tab: fewer unavailable hours for a teacher or one more suitable room often settles it.</p>
        <h3>Can I use it on a phone?</h3>
        <p>Yes. But plans on your phone and on your computer are separate; a backup file takes them from one to the other.</p>
        <h3>Does it cost anything?</h3>
        <p>No. It is free and open source.</p>
      </>,
    ),
  },
]

export function Guide() {
  useEffect(() => {
    document.title = t('Rehber · Timetably', 'Guide · Timetably')
    scrollTo(0, 0)
  }, [])
  return (
    <main className="list article guide">
      <header>
        <a href="#/">Timetably</a>
        <h1>{t('Rehber', 'Guide')}</h1>
      </header>
      <nav className="contents" aria-label={t('İçindekiler', 'Contents')}>
        {CHAPTERS.map(c => <button key={c.id} onClick={() => document.getElementById(c.id)!.scrollIntoView()}>{c.title}</button>)}
      </nav>
      {CHAPTERS.map(c => <section key={c.id} id={c.id}><h2>{c.title}</h2>{c.body}</section>)}
      <Footer />
    </main>
  )
}
