# Fırtına, filo ve savaş görüntüsü

25 Aralık 2026 · altıncı tur · sürüm 0.6.0

## Neden

Top dumanı gri küplerden oluşuyordu, canı %20'ye inen gemi hâlâ yepyeni görünüyordu. Hava hep açıktı. Teslim alınan gemi yağmadan sonra işe yaramıyordu.

## Ne eklendi

| Bölüm | İçerik |
|---|---|
| Savaş görüntüsü | Yumuşak duman ve alev; duman rüzgârla sürüklenir. Yaralı gemi yana yatar, yelkenleri delinir, güvertesinden duman ve ateş çıkar. Ateş edince gemi geri teper. Batan gemi yana yatarak ve başından ya da kıçından dalarak batar. |
| Hava | Bulut, yağmur, fırtına, sis. Oyunun ilk dakikalarında açık hava, yağmur, fırtına ve sis bu sırayla gelir, sonrası karışıktır. |
| Fırtına | Dalga iki katına çıkar, şimşek çakar. Tam yelkenle gidersen yelken yıpranır (en çok %35), yarım yelkende yıpranmaz. 30 saniye önce haber verilir. Dinince yakında bir enkaz belirir: sandıklar ve tayfaya katılan 3 kazazede. |
| Sis | Görüş kısalır, düşman da seni daha geç fark eder. |
| Filo | Yağmaladığın geminin yanında 14 saniye içinde bir kez daha F (dokunmatikte "Filoya kat"): leventlerin bir kısmı karşıya geçer, gemi senin olur. |

Preveze Muharebesi sürerken hava yumuşar, fırtına uyarısı ve enkaz çıkmaz.

## Filo kuralları

- Hak nama bağlı: Nam 3'te 1, Nam 7'de 2, Nam 12'de 3 gemi.
- Gemiler iki yanda, biraz önde yüzer. Yalnızca sana saldıran ya da senin vurduğun gemilere ateş eder; geçen tüccara dokunmaz.
- Canı dörtte birin altına inen gemi dövüşü bırakır. Batan gemi leventleriyle birlikte kaybolur.
- Limandaki "Filo" sekmesinde onarılır ve satılır (satış onay ister). Leventlerin günlük ücreti tayfanınkiyle birlikte ödenir.
- Hikâye ve kelle avı gemileri, hayalet gemi ve patron gemiler filoya katılamaz.
- Preveze'de filonun her gemisi için düşmanın canı %12 artar.

## Düzeltilenler

- Gösterge, barut harcamayan düz güllede "Barut 0" yazıyordu; barutsuz ateş edilemiyor sanılıyordu. Barut artık yalnızca zincir ve saçma seçiliyken görünür.
- Ekran kartı bağlantısı kopunca (arka plandaki telefon, yük altındaki bilgisayar) oyun beyaz ekranda kalabiliyordu. Artık durur, kaydeder, görüntü gelince sürer; gelmezse yenileme düğmesi çıkar.

## Telefon

Çözünürlük "Otomatik" iken kare hızı uzun süre düşük kalırsa çözünürlük kademe kademe iner (%85, %72, %60). Rahatlayınca bir kez geri çıkmayı dener. İndirmek hızlandırmıyorsa tam çözünürlüğe döner.

**Gerçek telefonda ölçülmedi.** Yalnızca mantığı test edildi.

## Ölçümler

**Preveze.** Basit bir bot her satırı 3 kez oynadı; hepsi zafer.

| Gemi | Filo | Süre | Kalan can | Kalan filo |
|---|---|---|---|---|
| Brigantin, gel. 2 | yok | 87-98 sn | %14-53 | - |
| Brigantin, gel. 2 | brigantin | 87-95 sn | %61-87 | 1, 1, 0 |
| Korvet, gel. 2 | yok | 80-107 sn | %44-58 | - |
| Korvet, gel. 2 | brigantin, şalupa | 95-106 sn | %57-65 | 0, 1, 2 |
| Fırkateyn, gel. 3 | yok | 78-88 sn | %35-86 | - |
| Fırkateyn, gel. 3 | korvet, 2 brigantin | 76-86 sn | %50-80 | 2, 2, 2 |

**Bir karenin çizim süresi** (bu bilgisayar, 4'er ölçüm).

| Sahne | 0.5.0 | 0.6.0 |
|---|---|---|
| Açık deniz | 6,9-7,7 ms | 6,4-7,3 ms |
| İstanbul | 8,8-9,8 ms | 8,8-10,1 ms |
| Dumanlı savaş | 9,0-11,0 ms | 7,9-9,7 ms |
| Yağmur | - | 6,6-8,1 ms |
| Fırtına | - | 6,9-8,0 ms |

Fark ölçüm oynaklığının içinde: ne hızlanma ne yavaşlama var.
