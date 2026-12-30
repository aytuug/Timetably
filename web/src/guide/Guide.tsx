import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Footer } from '../About'
import { t } from '../language'
import './guide.css'
import { SCENES } from './scenes'

const B = ({ children }: { children: ReactNode }) => <strong>{children}</strong>

type Chapter = { id: keyof typeof SCENES; title: string; lead: string; /** One for each step of the scene. */ steps: [title: string, text: ReactNode][]; tip: ReactNode }

/** The names of buttons and tabs in <B> are the ones on the screen; a test compares them. */
const CHAPTERS: Chapter[] = [
  {
    id: 'start',
    title: t('Önce bir dene', 'Try it first'),
    lead: t('Kendi verilerini girmeden, hazır örnekle iki dakikada tanı.', 'Get to know it in two minutes with a sample, before you enter your own data.'),
    steps: [
      [t('Örneği aç', 'Open the sample'), t(<>Ana sayfada <B>örnek lise</B> bağlantısına tıkla.</>, <>Click <B>sample high school</B> on the home page.</>)],
      [t('Programı oluştur', 'Create the timetable'), t(<><B>Program oluştur</B> düğmesine bas; dersler yerleşir.</>, <>Press <B>Create timetable</B> and the lessons find their places.</>)],
      [t('Bir dersi sürükle', 'Drag a lesson'), t('Bıraktığın yerde sabitlenir. Bir şeyle çakışırsa hemen kırmızı olur.', 'It is pinned where you drop it. If it clashes with something, that shows in red at once.')],
      [t('Gerisini ona bırak', 'Leave the rest to it'), t(<><B>Az değiştirerek iyileştir</B> çakışanları başka yere alır.</>, <><B>Improve with few changes</B> moves what is in the way.</>)],
    ],
    tip: t(<>Beğenmediğin her adımı <B>Geri al</B> ile geri alabilirsin.</>, <><B>Undo</B> takes back any step you do not like.</>),
  },
  {
    id: 'data',
    title: t('Verilerini gir', 'Enter your data'),
    lead: t('Ana sayfada “Yeni plan” de, sonra Veriler sekmesini soldan sağa doldur.', 'Choose “New plan” on the home page, then fill in the Data tab from left to right.'),
    steps: [
      [t('Okulun ve saatlerin', 'Your school and its hours'), t(<><B>Genel</B>: ders günleri, saatler, öğle arası, günlük sınırlar.</>, <><B>General</B>: days, hours, lunch break and daily limits.</>)],
      [t('Öğretmenler', 'Teachers'), t('Adı ve gelemediği saatler. İstersen günlük sınırı ve boş günü.', 'Their names and when they cannot come. If you like, a daily limit and days off.')],
      [t('Mekânlar ve gruplar', 'Rooms and groups'), t('Kaç kişilik, kaç öğrenci? Bazı derslerde bölünen sınıfı iki grup olarak yaz.', 'How many seats, how many students? Enter a class that is split for some lessons as two groups.')],
      [t('Dersler', 'Lessons'), t('Öğretmeni, grubu ve haftalık saati. “2, 1” yazarsan bir gün iki, başka bir gün bir saat olur.', 'The teacher, the group and the weekly hours. “2, 1” means two hours on one day and one on another.')],
      [t('Ya da hepsini Excel’den al', 'Or take it all from Excel'), t(<>Ana sayfadan <B>Excel şablonunu indir</B>, doldur, geri yükle. Hata varsa satırını söyler.</>, <><B>Download the Excel template</B> on the home page, fill it in and load it. Mistakes are listed with their row.</>)],
    ],
    tip: t(<>Özel koşulların mı var? <B>Kurallar</B> bölümünden seç ya da <B>Cümleyle yaz</B> bölümünde düz cümleyle anlat.</>, <>Special conditions? Choose them under <B>Rules</B>, or write plain sentences under <B>In sentences</B>.</>),
  },
  {
    id: 'timetable',
    title: t('Programı oluştur', 'Create the timetable'),
    lead: t('Sen süreyi seçersin, çakışmaları o çözer.', 'You choose the time it may take, it sorts out the clashes.'),
    steps: [
      [t('Süreyi seç, başlat', 'Choose the time and start'), t('Büyük ya da sıkışık okullarda 2 veya 10 dakika ver.', 'Allow 2 or 10 minutes for large or crowded schools.')],
      [t('Farklı gözlerle bak', 'Look from all sides'), t('Haftayı bir grubun, öğretmenin ya da mekânın gözünden incele.', 'See the week of a group, a teacher or a room.')],
      [t('Kalanı düzelt', 'Fix what is left'), t(<>Kural ihlali varsa <B>Az değiştirerek iyileştir</B>. Çözüm yoksa nedenini sayfanın üstünde yazar.</>, <>If a rule is broken, <B>Improve with few changes</B>. If there is no solution, the reason is given at the top.</>)],
      [t('Karşılaştır', 'Compare'), t(<><B>Alternatifler</B> ile başka programlar üret, en iyisini aç.</>, <>Make others with <B>Alternatives</B> and open the best one.</>)],
    ],
    tip: t(<><B>Baştan oluştur</B> sabitlenenler dışında her şeyi değiştirir. Duyurduğun bir programda onu kullanma.</>, <><B>Start afresh</B> changes everything except what is pinned. Do not use it once a timetable is announced.</>),
  },
  {
    id: 'exams',
    title: t('Sınavları planla', 'Plan the exams'),
    lead: t('Sınavlar sekmesi takvimi, gözetmenleri ve oturma planını hazırlar.', 'The Exams tab prepares the calendar, the invigilators and the seating.'),
    steps: [
      [t('Günleri ve salonları seç', 'Choose days and rooms'), t(<><B>Tarih ve salonlar</B>: günler, oturumlar, gözetmen sayısı.</>, <><B>Dates and rooms</B>: days, sessions, number of invigilators.</>)],
      [t('Listeyi sadeleştir', 'Tidy up the list'), t(<>Sınavı olmayan dersleri sil. <B>Şubelere ortak sınav yap</B> paralel sınıfları birleştirir.</>, <>Delete lessons without an exam. <B>Share exams between parallel classes</B> combines them.</>)],
      [t('Takvimi oluştur', 'Create the calendar'), t(<><B>Sınav programı oluştur</B> düğmesine bas. Bir sınava tıklayıp saatini ve salonunu değiştirebilirsin.</>, <>Press <B>Create exam timetable</B>. Click an exam to change its time and rooms.</>)],
      [t('Öğrencileri oturt', 'Seat the students'), t(<><B>Oturma planı</B> farklı sınavları yan yana getirir, kapı listelerini yazdırır.</>, <><B>Seating</B> puts different exams side by side and prints lists for the doors.</>)],
    ],
    tip: t('Oturma planını en son yazdır: takvim, salon ya da öğrenci listesi değişirse yerler de değişir.', 'Print the seating last: seats change if the calendar, the rooms or the list of students do.'),
  },
  {
    id: 'manage',
    title: t('Günlük işleri yürüt', 'Run the day'),
    lead: t('Yönetim sekmesi, program kullanılmaya başlayınca işe yarar.', 'The Manage tab is for the time when the timetable is in use.'),
    steps: [
      [t('Nöbetleri dağıt', 'Hand out supervision'), t(<>Nöbet yerlerini yaz, <B>Nöbetleri dağıt</B>. Herkese eşit düşer.</>, <>Enter the places and <B>Hand out turns</B>. Everybody gets an equal share.</>)],
      [t('Kim gelemedi?', 'Who is away?'), t('Günü ve öğretmeni seç; boş kalan dersleri görürsün.', 'Choose the day and the teacher, and see which lessons have nobody.')],
      [t('Yerine birini bul', 'Find someone'), t(<><B>Boş dersleri dağıt</B>: önce nöbetçiler, sonra okulda boş olanlar.</>, <><B>Find substitutes</B>: first those on supervision, then others at school who are free.</>)],
      [t('Özete bak', 'See the summary'), t('Hangi mekân ne kadar dolu, kimin kaç saati var, hangi saatler sıkışık.', 'How full the rooms are, who has how many hours, which hours are crowded.')],
    ],
    tip: t('Öğretmen günün yalnızca bir kısmında yoksa, geldiği saatlerin işaretini kaldır.', 'If someone is away for part of the day only, untick the hours they are there.'),
  },
  {
    id: 'share',
    title: t('Paylaş ve yedekle', 'Share and back up'),
    lead: t('Program hazır. Şimdi herkese ulaştır.', 'The timetable is ready. Now get it to everybody.'),
    steps: [
      [t('Excel indir', 'Download Excel'), t('Bütün liste, ayrıca her grup, öğretmen ve mekân için sayfa.', 'The whole list, and pages for every group, teacher and room.')],
      [t('Yazdır / PDF', 'Print / PDF'), t('Yazıcı yerine “PDF olarak kaydet”i seçersen dosya olur.', 'Choose “Save as PDF” instead of a printer to get a file.')],
      [t('Takvime ekle', 'Add to calendar'), t('Telefon ve bilgisayar takvimleri için dosya.', 'Files for the calendars of phones and computers.')],
      [t('Yedek indir', 'Download backup'), t(<>Planın tamamı tek dosyada. Başka bilgisayarda <B>Yedekten aç</B> ile açılır.</>, <>The complete plan in one file. <B>Open a backup</B> loads it on another computer.</>)],
    ],
    tip: t('Planların yalnızca bu tarayıcıda durur. Site verilerini silersen onlar da silinir; önemli değişikliklerden sonra yedek al.', 'Your plans are in this browser only. Clearing its site data deletes them, so make a backup after important changes.'),
  },
]

const QUESTIONS: [string, string][] = [
  [t('Verilerimi kim görüyor?', 'Who sees my data?'), t('Kimse. Hiçbir şey bir sunucuya gönderilmez, üyelik de yoktur.', 'Nobody. Nothing is sent to a server, and there are no accounts.')],
  [t('Kural ihlali bir türlü bitmiyor, ne yapayım?', 'Some rules stay broken. What can I do?'), t('Süreyi uzat. Yetmezse Program sekmesindeki en sıkışık yerlere bak: öğretmenin gelemediği saatleri azaltmak ya da uygun bir mekân eklemek çoğu zaman yeter.', 'Allow more time. If that is not enough, look at the tightest spots on the Timetable tab: fewer unavailable hours for a teacher or one more suitable room often settles it.')],
  [t('Telefondan kullanabilir miyim?', 'Can I use it on a phone?'), t('Evet. Ama telefondaki ve bilgisayardaki planlar ayrıdır; birinden diğerine yedek dosyasıyla taşınır.', 'Yes. But plans on your phone and on your computer are separate; a backup file takes them from one to the other.')],
  [t('Ücretli mi?', 'Does it cost anything?'), t('Hayır. Ücretsiz ve açık kaynaktır.', 'No. It is free and open source.')],
]

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** The pointer gets there first, then something happens. */
const ARRIVE = 1100
const STEP = 5000

export function Guide() {
  const [current, setCurrent] = useState<string>(CHAPTERS[0].id)
  const contents = useRef<HTMLElement>(null)
  useEffect(() => {
    document.title = t('Rehber · Timetably', 'Guide · Timetably')
    scrollTo(0, 0)
    // Whatever crosses the middle of the window is being read.
    const watch = new IntersectionObserver(entries => entries.forEach(e => e.isIntersecting && setCurrent(e.target.id)), { rootMargin: '-45% 0px -50% 0px' })
    document.querySelectorAll('.guide section[id]').forEach(s => watch.observe(s))
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    const nav = contents.current!
    const button = nav.querySelector<HTMLElement>('[aria-current="true"]')
    if (button) nav.scrollTo({ left: button.offsetLeft - (nav.clientWidth - button.offsetWidth) / 2, behavior: still() ? 'auto' : 'smooth' })
  }, [current])
  const go = (id: string) => document.getElementById(id)!.scrollIntoView({ behavior: still() ? 'auto' : 'smooth' })
  return (
    <main className="guide">
      <header>
        <a href="#/">Timetably</a>
        <h1>{t('Altı adımda Timetably', 'Timetably in six steps')}</h1>
        <p>{t('Her adımı küçük bir canlandırmayla izle. Bir maddeye tıklarsan o anı gösterir.', 'Watch each step in a small animation. Click a line to see that moment.')}</p>
      </header>
      <nav ref={contents} className="contents" aria-label={t('İçindekiler', 'Contents')}>
        {CHAPTERS.map((c, i) => <button key={c.id} aria-current={c.id === current} onClick={() => go(c.id)}><i>{i + 1}</i>{c.title}</button>)}
        <button aria-current={current === 'questions'} onClick={() => go('questions')}><i>?</i>{t('Sorular', 'Questions')}</button>
      </nav>
      {CHAPTERS.map((c, i) => <Part key={c.id} chapter={c} number={i + 1} />)}
      <section id="questions" className="questions">
        <h2>{t('Sık sorulanlar', 'Questions')}</h2>
        {QUESTIONS.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
      </section>
      <p className="ready"><a href="#/" className="cta">{t('Hazırım, başlayalım', 'I am ready, let’s start')}</a></p>
      <Footer />
    </main>
  )
}

/** Plays through its steps while it is on the screen, until someone picks a step or pauses it. */
function Part({ chapter: { id, title, lead, steps, tip }, number }: { chapter: Chapter; number: number }) {
  const [step, setStep] = useState(0)
  const [done, setDone] = useState(still)
  const [playing, setPlaying] = useState(() => !still())
  const [visible, setVisible] = useState(false)
  const picture = useRef<HTMLDivElement>(null)
  const show = (next: number) => {
    setStep(next)
    setDone(still())
  }
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.5 })
    watch.observe(picture.current!)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    if (!visible || done) return
    const timer = setTimeout(() => setDone(true), ARRIVE)
    return () => clearTimeout(timer)
  }, [visible, done, step])
  useEffect(() => {
    if (!visible || !playing) return
    const timer = setTimeout(() => show((step + 1) % steps.length), STEP)
    return () => clearTimeout(timer)
  }, [visible, playing, step, steps.length])
  const pick = (i: number) => {
    setPlaying(false)
    show(i)
    // On a phone the picture may be out of sight above the steps.
    if (!visible) picture.current!.scrollIntoView({ behavior: still() ? 'auto' : 'smooth', block: 'center' })
  }
  const Picture = SCENES[id]
  return (
    <section id={id} className={number % 2 ? 'part' : 'part turned'}>
      <div className="part-head">
        <span className="number" aria-hidden="true">{number}</span>
        <div><h2>{title}</h2><p>{lead}</p></div>
      </div>
      <div className="picture" ref={picture}>
        <Picture step={step} done={done} />
        <button className="play" onClick={() => setPlaying(!playing)} aria-label={playing ? t(`${title}: canlandırmayı durdur`, `${title}: pause the animation`) : t(`${title}: canlandırmayı oynat`, `${title}: play the animation`)}>
          {playing ? t('❚❚ Durdur', '❚❚ Pause') : t('▶ Oynat', '▶ Play')}
        </button>
      </div>
      <div className="steps">
        <ol>
          {steps.map(([name, text], i) => (
            <li key={name}>
              <button aria-current={i === step ? 'step' : undefined} onClick={() => pick(i)}>
                <b>{name}</b>
                <span>{text}</span>
                {i === step && playing && visible && <i className="progress" key={step} style={{ '--time': `${STEP}ms` } as CSSProperties} />}
              </button>
            </li>
          ))}
        </ol>
        <p className="tip">{tip}</p>
      </div>
    </section>
  )
}
