import { useEffect, type ReactNode } from 'react'

const AUTHOR = 'https://github.com/aytuug'
const SOURCE = `${AUTHOR}/timetably`

const External = ({ href, children }: { href: string; children: ReactNode }) =>
  <a href={href} target="_blank" rel="noopener">{children}</a>

/** GitHub has no address that gives a star right away; the button for it is at the top of the project's page. */
export const StarButton = () => (
  <a className="star" href={SOURCE} target="_blank" rel="noopener">
    <span aria-hidden="true">★</span> GitHub'da yıldız ver
  </a>
)

export function Highlights() {
  return (
    <section aria-label="Öne çıkanlar">
      <dl className="highlights">
        <div><dt>Çakışmaları kendisi çözer</dt><dd>Öğretmen, grup ve mekân çakışmalarını önler, boş saatleri azaltır.</dd></div>
        <div><dt>Son söz sende</dt><dd>Dersi sürükle, yerinde sabitle; gerisi olabildiğince az değişerek uyum sağlar.</dd></div>
        <div><dt>Verin sende kalır</dt><dd>Üyelik ve sunucu yok. Her şey bu tarayıcıda çalışır.</dd></div>
      </dl>
    </section>
  )
}

export function Footer() {
  return (
    <footer className="author">
      <span>Aytuğ Akın</span>
      <External href={AUTHOR}>GitHub</External>
      <External href={SOURCE}>Açık kaynak</External>
      <a href="#/nasil-calisiyor">Nasıl çalışıyor?</a>
    </footer>
  )
}

/** Median of five runs of 20 seconds each; the README says how they were made. */
const RESULTS = [
  ['Klasik genetik algoritma (bitirme projemdeki yöntem)', '0/5', '−92 / −3720', '0/5', '−6 / −2362'],
  ['Genetik algoritma + yerel arama', '2/5', '−1 / −50', '5/5', '0 / −60'],
  ['Aynısı, çaprazlama olmadan', '5/5', '0 / −70', '5/5', '0 / −13'],
  ['Timefold (hazır çözücü)', '4/5', '0 / −790', '5/5', '0 / −162'],
  ['Tavlama benzetimi (bu sitedeki)', '5/5', '0 / −20', '5/5', '0 / −16'],
]

export function HowItWorks() {
  useEffect(() => {
    document.title = 'Nasıl çalışıyor? · Timetably'
    scrollTo(0, 0)
  }, [])
  return (
    <main className="list article">
      <header>
        <a href="#/">Timetably</a>
        <h1>Nasıl çalışıyor?</h1>
      </header>
      <section>
        <h2>Problem</h2>
        <p>
          Her dersin bir saate ve bir mekâna yerleşmesi gerekir. Örnek üniversitede 126 ders var; olası programların
          hepsini denemek mümkün değil. Bu yüzden iki tür kural kullanılır: bozulursa programı geçersiz kılan zorunlu
          kurallar (öğretmen aynı anda iki yerde olamaz) ve bozulursa ceza puanı yazan tercihler (dersler arasında boş
          saat kalmasın).
        </p>
      </section>
      <section>
        <h2>Çözüm: tavlama benzetimi</h2>
        <p>
          Çözücü bir programdan başlar ve dersleri tek tek oynatır. Başta kötü adımları da kabul eder, böylece ilk bulduğu
          yere takılıp kalmaz; zaman geçtikçe seçici olur. Birkaç işlemci çekirdeği aynı anda farklı yollar dener,
          en iyisi alınır.
        </p>
        <p>
          Var olan bir programı iyileştirirken yeri değişen her ders de küçük bir ceza alır. Böylece bir dersi elle
          taşıdığında bütün okulun programı altüst olmaz.
        </p>
      </section>
      <section>
        <h2>Yöntemleri yarıştırdım</h2>
        <p>
          Bitirme projemdeki genetik algoritmayı yeniden yazıp aynı problem üzerinde başka yöntemlerle karşılaştırdım. İşi asıl yapanın
          yerel arama olduğu, iki programı çaprazlamanın ise zarar verdiği ortaya çıktı.
        </p>
        <div className="scroll">
          <table className="results">
            <thead>
              <tr><th>Yöntem</th><th>Lise: geçerli</th><th>Lise: puan</th><th>Üniversite: geçerli</th><th>Üniversite: puan</th></tr>
            </thead>
            <tbody>
              {RESULTS.map(([name, ...values]) => (
                <tr key={name}><th scope="row">{name}</th>{values.map((v, i) => <td key={i}>{v}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">
          Beş koşunun ortancası, her biri 20 saniye. Puan: zorunlu kural / tercih cezası; 0 / 0 kusursuzdur. Yalnızca iki
          örnek okul denendi, bazı yöntemlerin ayarları da bu örneklerde seçildi; bu yüzden genel bir sıralama değildir.
        </p>
      </section>
      <section>
        <h2>Neden sunucu yok?</h2>
        <p>
          Okul verisi kişisel veridir; onu korumanın en iyi yolu hiç almamak. Hesaplama, kayıt ve Excel dosyaları tamamen
          tarayıcıda. Sayfanın güvenlik ayarı da dışarıya veri bağlantısı kurmasını engeller.
        </p>
        <p>
          Sitedeki çözücü TypeScript ile yazıldı. Puanlaması, Java'daki Timefold modelinin aynı programlara verdiği
          puanlarla otomatik olarak karşılaştırılır.
        </p>
      </section>
      <Footer />
    </main>
  )
}
