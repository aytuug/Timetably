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

## Yol haritası

1. [x] Domain modeli, kısıtlar, testler, örnek veri
2. [ ] Genetik algoritma ile karşılaştırma
3. [ ] API ve kalıcılık
4. [ ] Arayüz
5. [ ] Açıklamalar, içe/dışa aktarma, doğal dille kural girme

## Bilinen sınırlar

- Öğretmen ve şube atamaları girdi olarak verilir, çözücü bunları seçmez.
- Haftalar aynıdır; tek/çift hafta ayrımı yoktur.
