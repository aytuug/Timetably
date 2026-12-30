import { useEffect, type ReactNode } from 'react'
import { LANGUAGES, switchLanguage, t, type Language } from './language'

const AUTHOR = 'https://github.com/aytuug'
const SOURCE = `${AUTHOR}/timetably`

const External = ({ href, children }: { href: string; children: ReactNode }) =>
  <a href={href} target="_blank" rel="noopener">{children}</a>

export const GUIDE = t('#/rehber', '#/guide')

export function Highlights() {
  return (
    <section aria-label={t('Öne çıkanlar', 'Highlights')}>
      <dl className="highlights">
        <div><dt>{t('Çakışmaları kendisi çözer', 'Resolves clashes by itself')}</dt><dd>{t('Öğretmen, grup ve mekân çakışmalarını önler, boş saatleri azaltır.', 'Prevents clashes of teachers, groups and rooms, and reduces gaps.')}</dd></div>
        <div><dt>{t('Son söz sende', 'You have the last word')}</dt><dd>{t('Dersi sürükle, yerinde sabitle; gerisi olabildiğince az değişerek uyum sağlar.', 'Drag a lesson and pin it; the rest adapts with as few changes as possible.')}</dd></div>
        <div><dt>{t('Verin sende kalır', 'Your data stays with you')}</dt><dd>{t('Üyelik ve sunucu yok. Her şey bu tarayıcıda çalışır.', 'No account, no server. Everything runs in this browser.')}</dd></div>
        <div><dt>{t('Programdan sonrası da var', 'It goes on after the timetable')}</dt><dd>{t('Sınav takvimi, gözetmen ve oturma planı, boş geçen dersler, nöbet çizelgesi.', 'Exams with invigilators and seating, substitutions, and a supervision rota.')}</dd></div>
      </dl>
    </section>
  )
}

export function Footer() {
  return (
    <footer className="author">
      <External href={AUTHOR}>GitHub</External>
      <External href={SOURCE}>{t('Açık kaynak', 'Open source')}</External>
      <a href={GUIDE}>{t('Rehber', 'Guide')}</a>
      <a href={t('#/nasil-calisiyor', '#/how-it-works')}>{t('Nasıl çalışıyor?', 'How does it work?')}</a>
      <button className="link" lang={t('en', 'tr')} onClick={() => switchLanguage(t<Language>('en', 'tr'))}>{LANGUAGES[t<Language>('en', 'tr')]}</button>
    </footer>
  )
}

/** Median of five runs of 20 seconds each; the README says how they were made. */
const RESULTS = [
  [t('Klasik genetik algoritma', 'Classic genetic algorithm'), '0/5', '−92 / −3720', '0/5', '−6 / −2362'],
  [t('Genetik algoritma + yerel arama', 'Genetic algorithm + local search'), '2/5', '−1 / −50', '5/5', '0 / −60'],
  [t('Aynısı, çaprazlama olmadan', 'The same without crossover'), '5/5', '0 / −70', '5/5', '0 / −13'],
  [t('Timefold (hazır çözücü)', 'Timefold (ready-made solver)'), '4/5', '0 / −790', '5/5', '0 / −162'],
  [t('Tavlama benzetimi (bu sitedeki)', 'Simulated annealing (this site)'), '5/5', '0 / −20', '5/5', '0 / −16'],
]

export function HowItWorks() {
  useEffect(() => {
    document.title = t('Nasıl çalışıyor? · Timetably', 'How does it work? · Timetably')
    scrollTo(0, 0)
  }, [])
  return (
    <main className="list article">
      <header>
        <a href="#/">Timetably</a>
        <h1>{t('Nasıl çalışıyor?', 'How does it work?')}</h1>
      </header>
      <section>
        <h2>{t('Problem', 'The problem')}</h2>
        <p>
          {t('Her dersin bir saate ve bir mekâna yerleşmesi gerekir. Örnek üniversitede 126 ders var; olası programların hepsini denemek mümkün değil. Bu yüzden iki tür kural kullanılır: bozulursa programı geçersiz kılan zorunlu kurallar (öğretmen aynı anda iki yerde olamaz) ve bozulursa ceza puanı yazan tercihler (dersler arasında boş saat kalmasın).', 'Every lesson needs a time and a room. The sample university has 126 lessons; trying every possible timetable is out of the question. So there are two kinds of rules: mandatory ones, which make a timetable invalid when broken (a teacher cannot be in two places at once), and preferences, which cost penalty points (no gaps between lessons).')}
        </p>
      </section>
      <section>
        <h2>{t('Çözüm: tavlama benzetimi', 'The solution: simulated annealing')}</h2>
        <p>
          {t('Çözücü bir programdan başlar ve dersleri tek tek oynatır. Başta kötü adımları da kabul eder, böylece ilk bulduğu yere takılıp kalmaz; zaman geçtikçe seçici olur. Birkaç işlemci çekirdeği aynı anda farklı yollar dener, en iyisi alınır.', 'The solver starts from some timetable and moves lessons one at a time. At first it also accepts steps for the worse, so that it does not get stuck at the first thing it finds; as time passes it becomes choosy. Several processor cores try different paths at once, and the best result counts.')}
        </p>
        <p>
          {t('Var olan bir programı iyileştirirken yeri değişen her ders de küçük bir ceza alır. Böylece bir dersi elle taşıdığında bütün okulun programı altüst olmaz.', 'When an existing timetable is improved, every lesson that changes its place costs a little too. That way moving one lesson by hand does not turn the whole school upside down.')}
        </p>
      </section>
      <section>
        <h2>{t('Yöntemleri yarıştırdım', 'A race between methods')}</h2>
        <p>
          {t('Genetik algoritmaları, hazır bir çözücüyü ve sitedeki yöntemi aynı problem üzerinde karşılaştırdım. İşi asıl yapanın yerel arama olduğu, iki programı çaprazlamanın ise zarar verdiği ortaya çıktı.', 'I compared genetic algorithms, a ready-made solver and the method used here on the same problems. It turned out that local search does the real work, while crossing two timetables does harm.')}
        </p>
        <div className="scroll">
          <table className="results">
            <thead>
              <tr><th>{t('Yöntem', 'Method')}</th><th>{t('Lise: geçerli', 'High school: valid')}</th><th>{t('Lise: puan', 'High school: score')}</th><th>{t('Üniversite: geçerli', 'University: valid')}</th><th>{t('Üniversite: puan', 'University: score')}</th></tr>
            </thead>
            <tbody>
              {RESULTS.map(([name, ...values]) => (
                <tr key={name}><th scope="row">{name}</th>{values.map((v, i) => <td key={i}>{v}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">
          {t('Beş koşunun ortancası, her biri 20 saniye. Puan: zorunlu kural / tercih cezası; 0 / 0 kusursuzdur. Yalnızca iki örnek okul denendi, bazı yöntemlerin ayarları da bu örneklerde seçildi; bu yüzden genel bir sıralama değildir.', 'Median of five runs of 20 seconds each. Score: mandatory rules / penalty for preferences; 0 / 0 is perfect. Only two sample schools were tried, and some methods were tuned on them, so this is not a general ranking.')}
        </p>
      </section>
      <section>
        <h2>{t('Neden sunucu yok?', 'Why is there no server?')}</h2>
        <p>
          {t('Okul verisi kişisel veridir; onu korumanın en iyi yolu hiç almamak. Hesaplama, kayıt ve Excel dosyaları tamamen tarayıcıda. Sayfanın güvenlik ayarı da dışarıya veri bağlantısı kurmasını engeller.', "School data is personal data, and the best way to protect it is never to receive it. Solving, saving and Excel files all happen in the browser. The page's security policy also keeps it from opening data connections to the outside.")}
        </p>
        <p>
          {t("Sitedeki çözücü TypeScript ile yazıldı. Puanlaması, Java'daki Timefold modelinin aynı programlara verdiği puanlarla otomatik olarak karşılaştırılır.", 'The solver is written in TypeScript. Its scoring is automatically compared with the scores a Timefold model in Java gives the same timetables.')}
        </p>
      </section>
      <Footer />
    </main>
  )
}
