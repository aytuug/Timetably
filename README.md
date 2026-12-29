# ttexecuter v2

Üniversiteler ve okullar için ders programı oluşturucu. Bitirme projesi olan `ttexecuter-be`'nin sıfırdan yazılmış hâli.

## Çalıştırma

Java 25 ve Maven gerekir.

```
mvn test
mvn -q compile org.codehaus.mojo:exec-maven-plugin:3.5.0:java -pl engine -Dexec.args=30
```

İkinci komut örnek lise ve üniversiteyi 30'ar saniye çözüp sonucu yazdırır.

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
3. [ ] API ve kalıcılık
4. [ ] Arayüz
5. [ ] Açıklamalar, içe/dışa aktarma, doğal dille kural girme

## Bilinen sınırlar

- Öğretmen ve şube atamaları girdi olarak verilir, çözücü bunları seçmez.
- Haftalar aynıdır; tek/çift hafta ayrımı yoktur.
