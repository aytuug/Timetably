# Timetably

Üniversiteler ve okullar için ücretsiz ders programı oluşturucu.

Her şey tarayıcıda çalışır: sunucu, veritabanı ve üyelik yoktur. Girilen veriler bilgisayardan çıkmaz; derlenen sayfa
tarayıcıya dışarıya bağlantı kurmayı da yasaklar (`connect-src 'none'`).

**In English:** Timetably is a free, open-source timetable maker for universities and schools. It runs entirely in the browser,
with no server and no accounts, and is available in English and Turkish: https://aytuug.github.io/timetably/

## Neler yapar?

- **Veriler:** öğretmenler ve gelemedikleri saatler, mekânlar, gruplar, dersler, tercihlerin önemi
- **Excel'den al:** şablonu indir, doldur, geri yükle; hatalar sayfa ve satır numarasıyla listelenir. Var olan bir planın verileri de Excel'e alınıp düzenlenebilir
- **Cümleyle yaz:** "Ayşe Yılmaz pazartesi öğleden sonra gelemez" gibi cümleleri kurala çevirir. Belirli cümle kalıplarını tarayıcıda çözer (yapay zekâ servisi kullanmaz); anlamadığı kelime olursa uygulamaz, söyler
- **Program:** grup, öğretmen ya da mekâna göre haftalık görünüm; dersler sürüklenerek taşınır, bozulan kurallar hemen görünür
- **Az değiştirerek iyileştir:** elle taşınan dersleri yerinde tutar, kuralları olabildiğince az ders taşıyarak düzeltir
- **Alternatifler:** aynı verilerle en çok altı program saklar, boş saat ve tercihlere göre yan yana karşılaştırır
- **Neden çözüm yok?:** veriler kurallara uyan bir programa izin vermiyorsa nedenini ve ne yapılabileceğini söyler. Yalnızca kesin olanları yazar; hiçbir neden bulamaması çözüm olduğunu kanıtlamaz
- **Yedek:** planı program, sabit dersler ve tercihlerle birlikte tek dosyaya kaydeder, başka tarayıcıda geri açar
- **Kurallar:** öğretmenin gelemediği ve dersin olamayacağı saatler, öğretmen ve öğrenci için günlük saat sınırı, öğretmene boş gün
- **Sınavlar:** aynı verilerle vize, final ya da ortak sınav programı. Tarih, oturum ve salonları ayarlar; öğrencinin iki sınavını çakıştırmaz, günlük sınırı aşmaz, büyük sınavları salonlara böler, oturumdan kısa ya da uzun sınavları hesaba katar, gözetmenlik görevlerini eşit dağıtır. Excel ve PDF olarak alınır
- **Oturma planı:** her öğrenciye salon ve sıra verir, aynı saatteki sınavları karıştırır; kapı ve öğrenci listelerini basar
- **Boş geçen dersler:** gelemeyen öğretmenin derslerini ve o saatte müsait olanları gösterir, görevleri eşit dağıtır
- **Nöbet:** nöbet yerlerini ders yüküne göre eşit dağıtır
- **Özet:** mekânların doluluğu, öğretmenlerin haftası, sıkışık saatler
- **Rehber:** sitenin içinde, adım adım (`#/rehber`)
- **Yazdır / PDF:** grup, öğretmen ya da mekân başına bir sayfa
- **Takvime ekle:** ders ve sınav programı, kişi başına bir takvim dosyası (.ics) olarak iner; telefon ve Google Takvim açar
- **Türkçe ve İngilizce:** dil tarayıcıya göre seçilir, ayarlardan değişir. İki dildeki Excel dosyaları da açılır; "Cümleyle yaz" yalnızca Türkçedir
- **Telefon ve ayarlar:** telefonda gün gün görünüm; açık ve koyu görünüm, dört renk teması, üç yazı boyutu
- **Excel indir:** tüm dersler, ayrıca her grup, öğretmen ve mekân için yazdırılabilir haftalık sayfa

Planlar yalnızca o tarayıcıda (IndexedDB) saklanır; site verileri silinirse planlar da silinir. Bu yüzden ara sıra yedek almak gerekir.

## Çalıştırma

Node.js 26 gerekir:

```
cd web
npm install
npm run dev
```

Testler için `npm test`, yayınlanacak dosyalar (`web/dist`) için `npm run build`. Çıkan dosyalar herhangi bir statik
sunucuda çalışır. GitHub Pages için depo ayarlarında Pages kaynağı "GitHub Actions" seçilir, sonra "Siteyi yayınla" iş
akışı elle başlatılır; kendiliğinden yayın yapılmaz.

## Yapı

- `web/src/solver`: çözücü (tavlama benzetimi). Birkaç Web Worker aynı anda farklı tohumlarla arar, en iyisi alınır.
- `web/src/excel`: .xlsx okuma ve yazma
- `web/src/diagnose.ts`: "Neden çözüm yok?" (ders saatlerini uygun saatlerle eşleştirir)
- `web/src/exams`: sınav programı (kurallar, çözücü, ekranlar)
- `web/src/manage`: boş geçen dersler, nöbet, özet
- `web/src/understand.ts`: Türkçe cümleleri kurala çevirme
- `web/src`: arayüz (React), tarayıcıdaki kayıt ve yedekleme
- `engine`: Java ile Timefold ve genetik algoritmalar. Siteye girmez; karşılaştırma ve doğrulama içindir. Sitenin
  çözücüsü, puanlarını Timefold'un aynı programlara verdiği puanlarla karşılaştıran testlerden geçer.
  Ders saatleri, günlük sınırlar ve boş gün kuralları yalnızca sitededir.

Java tarafı için Java 25 ve Maven gerekir: `mvn test`. Bir kural değişirse sitenin testlerindeki referans puanlar
yeniden üretilir:

```
mvn -q compile org.codehaus.mojo:exec-maven-plugin:3.5.0:java -pl engine -Dexec.mainClass=com.aytugakin.ttexecuter.engine.comparison.ReferenceScores "-Dexec.args=web/src/solver/timefold-scores.json"
```

## Model

- **StudentGroup**: birebir aynı derslere giren öğrenciler. Okulda sınıf (ya da bölünen sınıfın yarısı),
  üniversitede ders kayıtlarından türetilir. İki kurum tipi bu sayede aynı motoru kullanır.
- **Section**: bir dersin bir öğretmence verilen şubesi. `[2, 1]` = haftada 2 + 1 saat.
- **Lesson**: şubenin haftalık tek bir oturumu. Çözücü başlangıç saatini ve mekânını seçer.
- **TimetableConstraints**: zorunlu kurallar ve tercihler. Ağırlıklar kurum bazında değiştirilebilir.
- **TimetableAudit**: zorunlu kuralları çözücüden bağımsız olarak yeniden denetler.

## Karşılaştırma

Farklı yöntemler aynı model üzerinde yarıştırıldı: genetik algoritmalar (GA), Timefold ve sitenin kendi çözücüsü.
Her koşu 20 saniye ve tek iş parçacığı; 5 farklı tohum. Bütün sonuçlar aynı hakemle yeniden puanlandı.

| Yöntem | Lise: geçerli | Lise: medyan | Üniversite: geçerli | Üniversite: medyan |
|---|---|---|---|---|
| Klasik GA | 0/5 | -92/-3720 | 0/5 | -6/-2362 |
| Memetik GA (GA + yerel arama) | 2/5 | -1/-50 | 5/5 | 0/-60 |
| Memetik, çaprazlamasız | 5/5 | 0/-70 | 5/5 | 0/-13 |
| Timefold | 4/5 | 0/-790 | 5/5 | 0/-162 |
| Tavlama benzetimi (sitenin çözücüsü, tarayıcıda) | 5/5 | 0/-20 | 5/5 | 0/-16 |

Puan: zorunlu kural / tercih cezası; 0/0 kusursuzdur. İşi yapan yerel aramadır, çaprazlama ise zarar verir:
iki iyi programın karışımı genelde iyi bir program değildir.

Bu tablo genel bir sıralama değildir: yalnızca iki örnek var, memetik GA ile tavlamanın parametreleri bu
örneklerde seçildi, tavlama Java yerine tarayıcıda koştu ve Timefold için benzer bir parametre taraması yapılmadı.

Java yöntemlerini tekrarlamak için (koşu başına saniye, tohum sayısı):

```
mvn -q compile org.codehaus.mojo:exec-maven-plugin:3.5.0:java -pl engine -Dexec.mainClass=com.aytugakin.ttexecuter.engine.comparison.Comparison "-Dexec.args=20 5"
```

## Yol haritası

1. [x] Domain modeli, kısıtlar, testler, örnek veri
2. [x] Genetik algoritma ile karşılaştırma
3. [x] Arayüz
4. [x] Excel ile veri alma ve aktarma
5. [x] Sunucusuz, tarayıcıda çalışan sürüm
6. [x] "Neden çözüm yok?" açıklaması, yedekleme
7. [x] Doğal dille kural girme

## Bilinen sınırlar

- Öğretmen ve şube atamaları girdi olarak verilir, çözücü bunları seçmez.
- Planlar tarayıcılar arasında eşitlenmez. Yedek dosyasıyla elle taşınabilir.
- Haftalar aynıdır; tek/çift hafta ayrımı yoktur.

## Lisans

[Apache 2.0](LICENSE). Karşılaştırma için [Timefold](https://github.com/TimefoldAI/timefold-solver)'un açık kaynak sürümü kullanılır.
