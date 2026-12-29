# ttexecuter v2

Üniversiteler ve okullar için ücretsiz ders programı oluşturucu. Bitirme projesi olan `ttexecuter-be`'nin sıfırdan yazılmış hâli.

## Çalıştırma

Yalnızca Docker gerekir:

```
docker compose up --build
```

API `http://localhost:8080` adresinde açılır. Örnek liseyi yükleyip çözmek ve Excel olarak indirmek için:

```
curl -i -X POST localhost:8080/api/plans/samples/HIGH_SCHOOL     # Location başlığında planın adresi döner
curl -X POST "localhost:8080/api/plans/<id>/solve?seconds=30"
curl -OJ localhost:8080/api/plans/<id>/timetable.xlsx
```

| İstek | İş |
|---|---|
| `GET, POST /api/plans` | Planları listeler, yeni plan ekler |
| `GET, PUT, DELETE /api/plans/{id}` | Planı getirir, değiştirir, siler |
| `POST /api/plans/samples/{HIGH_SCHOOL\|UNIVERSITY}` | Örnek plan ekler |
| `POST /api/plans/{id}/solve?seconds=30` | Arka planda çözmeye başlar; ilerleme `GET` ile izlenir |
| `POST /api/plans/{id}/stop` | Çözmeyi durdurur, o ana kadarki en iyi programı saklar |
| `GET /api/plans/{id}/timetable` | Programı ve varsa kural ihlallerini verir |
| `GET /api/plans/{id}/timetable.xlsx` | Excel: tüm dersler, ayrıca her grup, öğretmen ve mekân için haftalık sayfa |

Kullanıcı hesabı henüz yoktur; bu yüzden uygulama yalnızca aynı bilgisayardan erişime açıktır.

## Geliştirme

Java 25 ve Maven gerekir. API testleri gerçek PostgreSQL ile çalıştığı için Docker açık olmalıdır.

```
mvn test
mvn -q compile org.codehaus.mojo:exec-maven-plugin:3.5.0:java -pl engine -Dexec.args=30
```

İkinci komut örnek lise ve üniversiteyi API olmadan 30'ar saniye çözüp sonucu yazdırır.

## Model

- **StudentGroup**: birebir aynı derslere giren öğrenciler. Okulda sınıf (ya da bölünen sınıfın yarısı),
  üniversitede ders kayıtlarından türetilir. İki kurum tipi bu sayede aynı motoru kullanır.
- **Section**: bir dersin bir öğretmence verilen şubesi. `[2, 1]` = haftada 2 + 1 saat.
- **Lesson**: şubenin haftalık tek bir oturumu. Çözücü başlangıç saatini ve mekânını seçer.
- **TimetableConstraints**: zorunlu kurallar ve tercihler. Ağırlıklar kurum bazında değiştirilebilir.
- **TimetableAudit**: zorunlu kuralları çözücüden bağımsız olarak yeniden denetler.

## Karşılaştırma

Bitirme projesindeki genetik algoritma (GA) aynı model üzerine yeniden yazıldı ve Timefold ile yarıştırıldı.
Her koşu 20 saniye ve tek iş parçacığı; 5 farklı tohum. Bütün sonuçlar aynı hakemle yeniden puanlandı.

| Yöntem | Lise: geçerli | Lise: medyan | Üniversite: geçerli | Üniversite: medyan |
|---|---|---|---|---|
| Klasik GA (v1'in operatör ve parametreleri) | 0/5 | -92/-3720 | 0/5 | -6/-2362 |
| Memetik GA (GA + yerel arama) | 2/5 | -1/-50 | 5/5 | 0/-60 |
| Memetik, çaprazlamasız | 5/5 | 0/-70 | 5/5 | 0/-13 |
| Timefold | 4/5 | 0/-790 | 5/5 | 0/-162 |

Puan: zorunlu kural / tercih cezası; 0/0 kusursuzdur. İşi yapan yerel aramadır, çaprazlama ise zarar verir:
iki iyi programın karışımı genelde iyi bir program değildir.

Bu tablo genel bir sıralama değildir: yalnızca iki örnek var, memetik GA'nın parametreleri bu örneklerde (başka
tohumlarla) seçildi ve Timefold için benzer bir parametre taraması yapılmadı.

Tekrarlamak için (koşu başına saniye, tohum sayısı):

```
mvn -q compile org.codehaus.mojo:exec-maven-plugin:3.5.0:java -pl engine -Dexec.mainClass=com.aytugakin.ttexecuter.engine.comparison.Comparison "-Dexec.args=20 5"
```

## Yol haritası

1. [x] Domain modeli, kısıtlar, testler, örnek veri
2. [x] Genetik algoritma ile karşılaştırma
3. [x] API ve kalıcılık
4. [ ] Arayüz
5. [ ] Açıklamalar, Excel'den veri alma, doğal dille kural girme (Excel'e aktarma hazır)

## Bilinen sınırlar

- Öğretmen ve şube atamaları girdi olarak verilir, çözücü bunları seçmez.
- Haftalar aynıdır; tek/çift hafta ayrımı yoktur.
