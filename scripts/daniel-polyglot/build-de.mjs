// Daniel PolyGlot — Deutsch curriculum builder (phase 2).
// Harvests REAL in-repo content, dedupes, tags level/topic/source, and writes
// public/daniel-polyglot/data/curriculum/de/{manifest,curriculum-map,<level>}.json
// Sources: elio-tu-vung (1800), elio-noi (47 telc Teil-2 lessons), polyglot-path
// (parallel EN/ZH/pinyin/VI/DE), telc-b2 data (vocab/grammar/diagnostic/content),
// situations-game a/b/c, specialties, explore-lessons, de.js sample lesson,
// HSK bank Deutsch column (parallel fill + lexical bank, labelled hsk-reverse),
// reading imports (telc Lesen sets), videos/de-*.json (lessonKey links).
// Nothing is padded: counts in the manifest are unique items actually emitted;
// targets vs done vs missing are reported per level.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'public/daniel-polyglot/data/curriculum/de');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const TARGET = { // from daniel-polyglot-giao-trinh-va-ke-hoach-chi-tiet.md §3.3
  topics: { A1: 16, A2: 18, B1: 20, B2: 22, C1: 22, C2: 18 },
  vocabPerTopic: { A1: 55, A2: 65, B1: 80, B2: 90, C1: 100, C2: 110 },
  corePerTopic: { A1: 10, A2: 12, B1: 15, B2: 15, C1: 18, C2: 20 },
  lexicalUnique: 8000, professionalUnique: 1000, coreSentences: 1762,
  dialogues: 232, readings: 232, grammarNodes: 300, grammarSlots: 348,
  shadowing: 580, roleplay: 348, writing: 232, exercises: 4640,
};

// [titleVi (plan), titleDe, match keywords (vi/de stems, lowercase)]
const TOPICS = {
A1: [
['Chào hỏi, tên, quốc tịch, ngôn ngữ','Begrüßung, Name, Nationalität, Sprachen','chào tên quốc tịch ngôn ngữ hallo name land sprache'],
['Số, tuổi, điện thoại, địa chỉ','Zahlen, Alter, Telefon, Adresse','số tuổi điện thoại địa chỉ zahl alter telefon adresse nummer'],
['Gia đình','Familie','gia đình bố mẹ anh chị familie vater mutter kind'],
['Nhà ở, đồ vật','Wohnen und Gegenstände','nhà phòng đồ vật bàn ghế wohnung zimmer tisch stuhl bett'],
['Thời gian, lịch, thói quen','Zeit, Kalender, Gewohnheiten','giờ ngày lịch thói quen uhr tag woche morgen abend'],
['Ăn uống, gọi món','Essen und Trinken, bestellen','ăn uống gọi món nhà hàng essen trinken restaurant kaffee brot'],
['Mua sắm, giá, màu, quần áo','Einkaufen, Preise, Farben, Kleidung','mua giá màu quần áo kaufen preis farbe kleidung geld'],
['Đường, phương tiện, vị trí','Weg, Verkehrsmittel, Orte','đường xe buýt tàu vị trí straße bus zug links rechts stadt'],
['Thời tiết, mùa','Wetter und Jahreszeiten','thời tiết mưa nắng mùa wetter regen sonne kalt warm'],
['Cơ thể, cảm giác, bệnh nhẹ','Körper, Gefühle, leichte Krankheit','cơ thể đau bệnh mệt körper kopf schmerz krank arzt'],
['Trường, học tiếng Đức','Schule und Deutsch lernen','trường học lớp giáo viên schule lernen lehrer buch wort'],
['Nghề, nơi làm việc','Beruf und Arbeitsplatz','nghề công việc làm việc beruf arbeit firma kollege'],
['Sở thích, cuối tuần','Hobbys und Wochenende','sở thích cuối tuần thể thao nhạc hobby wochenende sport musik film'],
['Hẹn, mời, xin lỗi, cảm ơn','Termine, Einladungen, Entschuldigung, Dank','hẹn mời xin lỗi cảm ơn termin einladung danke entschuldigung'],
['Khách sạn, nhà hàng, bếp (nhận diện)','Hotel, Restaurant, Küche erkennen','khách sạn phòng bếp hotel zimmer küche frühstück schlüssel'],
['Ngày đầu đi làm','Der erste Arbeitstag','ngày đầu đi làm ca chỉ dẫn arbeitstag schicht anweisung pause'],
],
A2: [
['Kể hôm qua, cuối tuần','Gestern und Wochenende erzählen','hôm qua cuối tuần kể gestern wochenende erzählt'],
['Gia đình, bạn bè, tính cách','Familie, Freunde, Charakter','bạn bè tính cách freund charakter nett freundlich'],
['Nhà ở, thuê phòng, nội thất','Wohnen, Zimmer mieten, Möbel','thuê phòng nội thất miete möbel wohnung küche bad'],
['Sức khỏe, bác sĩ, nhà thuốc','Gesundheit, Arzt, Apotheke','bác sĩ nhà thuốc thuốc gesundheit arzt apotheke medikament'],
['Ăn uống, công thức, dị ứng','Essen, Rezepte, Allergien','công thức nấu dị ứng rezept kochen allergie zutaten'],
['Mua sắm, đổi trả, khiếu nại nhẹ','Einkaufen, Umtausch, Reklamation','đổi trả khiếu nại hóa đơn umtausch reklamation rechnung'],
['Du lịch, khách sạn, đặt phòng','Reisen, Hotel, Zimmer buchen','du lịch đặt phòng khách sạn reise hotel buchen urlaub'],
['Giao thông, sự cố','Verkehr und Pannen','giao thông trễ chuyến vé verkehr verspätung fahrkarte bahnhof'],
['Công việc, ca, đồng nghiệp','Arbeit, Schicht, Kollegen','ca làm đồng nghiệp nhiệm vụ schicht kollege aufgabe chef'],
['Học tập, khóa học, thi','Lernen, Kurse, Prüfungen','khóa học thi bài tập kurs prüfung lernen hausaufgabe'],
['Điện thoại, email, tin nhắn công việc','Telefon, E-Mail, Arbeitsnachrichten','điện thoại email tin nhắn telefon e-mail nachricht anrufen'],
['Ngân hàng, tiền, hóa đơn','Bank, Geld, Rechnungen','ngân hàng tiền hóa đơn tài khoản bank geld rechnung konto'],
['Thể thao, giải trí, truyền thông','Sport, Freizeit, Medien','thể thao phim truyền hình sport film fernsehen internet'],
['Thời tiết, thiên nhiên, môi trường gần','Wetter, Natur, Umwelt in der Nähe','thiên nhiên môi trường cây wetter natur umwelt baum'],
['Lễ hội, văn hóa','Feste und Kultur','lễ hội văn hóa sinh nhật fest kultur geburtstag feiern'],
['Buồng phòng','Housekeeping: Zimmer reinigen','buồng phòng dọn phòng khăn ga zimmer reinigen handtuch bett'],
['Bếp, vệ sinh, an toàn','Küche, Hygiene, Sicherheit','bếp vệ sinh an toàn dao küche hygiene sicherheit messer'],
['Bán hàng, thanh toán','Verkauf und Bezahlung','bán hàng khách hàng thanh toán verkauf kunde bezahlen karte'],
],
B1: [
['Tiểu sử, học vấn, kinh nghiệm','Lebenslauf, Ausbildung, Erfahrung','tiểu sử học vấn kinh nghiệm lebenslauf ausbildung erfahrung studium'],
['Phỏng vấn giới thiệu','Vorstellungsgespräch: sich vorstellen','phỏng vấn giới thiệu bản thân vorstellungsgespräch vorstellen'],
['Điểm mạnh, điểm yếu, động lực','Stärken, Schwächen, Motivation','điểm mạnh yếu động lực stärke schwäche motivation'],
['Ngày làm, ca, nhiệm vụ','Arbeitstag, Schicht, Aufgaben','ca nhiệm vụ kế hoạch schicht aufgabe arbeitsplan'],
['An toàn, nội quy','Sicherheit und Regeln','an toàn nội quy bảo hộ sicherheit regel schutzausrüstung'],
['Máy móc, dụng cụ, báo lỗi','Maschinen, Werkzeuge, Fehler melden','máy dụng cụ lỗi sự cố maschine werkzeug fehler störung'],
['Bếp, vệ sinh, dị ứng, chuẩn bị, phục vụ','Küche: Hygiene, Allergien, Vorbereitung, Service','bếp vệ sinh dị ứng phục vụ küche hygiene allergie service'],
['Buồng phòng, quy trình, yêu cầu khách','Housekeeping: Ablauf und Gästewünsche','buồng phòng quy trình khách zimmerreinigung gast wunsch'],
['Bán hàng, tư vấn, mở thẻ, xử lý từ chối','Verkauf: Beratung, Karten, Einwände','bán hàng tư vấn mở thẻ khách verkauf beratung karte kunde'],
['Nhà ở, hợp đồng, hàng xóm','Wohnen, Mietvertrag, Nachbarn','hợp đồng thuê hàng xóm mietvertrag nachbar miete'],
['Sức khỏe, bảo hiểm, nghỉ ốm','Gesundheit, Versicherung, Krankmeldung','bảo hiểm nghỉ ốm bác sĩ versicherung krankmeldung arzt'],
['Tiền, ngân hàng, lương, chi phí','Geld, Bank, Gehalt, Kosten','lương chi phí ngân hàng gehalt kosten bank steuer'],
['Giáo dục, đào tạo nghề, học tiếng Đức','Bildung, Ausbildung, Deutsch lernen','đào tạo nghề giáo dục ausbildung bildung kurs prüfung'],
['Du lịch, giao thông, sự cố','Reisen, Verkehr, Zwischenfälle','du lịch sự cố chuyến bay reise verkehr flug gepäck'],
['Môi trường, tiêu dùng','Umwelt und Konsum','môi trường tiêu dùng rác umwelt konsum müll recycling'],
['Truyền thông, mạng xã hội, công nghệ','Medien, soziale Netzwerke, Technik','mạng xã hội công nghệ điện thoại medien smartphone internet'],
['Gia đình, quan hệ, xã hội','Familie, Beziehungen, Gesellschaft','quan hệ xã hội gia đình beziehung gesellschaft familie'],
['Văn hóa, lễ hội, khác biệt Việt–Đức','Kultur, Feste, Vietnam und Deutschland','văn hóa lễ hội phong tục kultur fest tradition'],
['Ý kiến ưu/nhược, đề xuất','Meinung: Vor- und Nachteile, Vorschläge','ý kiến ưu điểm nhược điểm vorschlag vorteil nachteil meinung'],
['Kế hoạch, mục tiêu nghề','Pläne und Berufsziele','kế hoạch mục tiêu tương lai plan ziel zukunft beruf'],
],
B2: [
['Hồ sơ nghề, định hướng','Berufsprofil und Orientierung','hồ sơ nghề định hướng berufsprofil orientierung karriere'],
['Phỏng vấn nâng cao, đàm phán điều kiện','Interview und Bedingungen verhandeln','phỏng vấn đàm phán lương verhandlung gehalt bedingungen'],
['Sản xuất, kiểm tra chất lượng','Produktion und Qualitätsprüfung','sản xuất chất lượng kiểm tra produktion qualität prüfung'],
['Vận hành laser, vật liệu, thông số, lỗi, bảo trì','Laseranlage: Material, Parameter, Fehler, Wartung','laser vật liệu thông số bảo trì laser material wartung parameter'],
['An toàn, rủi ro, báo cáo sự cố','Sicherheit, Risiken, Unfallbericht','rủi ro sự cố báo cáo unfall risiko sicherheit bericht'],
['Bếp chuyên nghiệp, ca, vệ sinh, chất lượng','Profiküche: Schicht, Hygiene, Qualität','bếp chuyên nghiệp vệ sinh chất lượng küche hygiene qualität'],
['Khách sạn, khiếu nại, dịch vụ, phối hợp','Hotel: Beschwerden, Service, Teamarbeit','khách sạn khiếu nại dịch vụ hotel beschwerde service gast'],
['Bán hàng, nhu cầu, thuyết phục, hậu mãi','Verkauf: Bedarf, Überzeugung, After-Sales','bán hàng thuyết phục khách hàng verkauf kunde bedarf service'],
['Hợp đồng, lương, thuế, bảo hiểm','Vertrag, Gehalt, Steuern, Versicherung','hợp đồng thuế bảo hiểm vertrag steuer versicherung gehalt'],
['Đào tạo, chứng chỉ, thăng tiến','Weiterbildung, Zertifikate, Aufstieg','đào tạo chứng chỉ thăng tiến weiterbildung zertifikat aufstieg'],
['Công nghệ, tự động hóa, AI','Technik, Automatisierung, KI','tự động hóa công nghệ robot automatisierung technik roboter'],
['Môi trường, năng lượng, sản xuất bền vững','Umwelt, Energie, nachhaltige Produktion','năng lượng bền vững khí hậu energie nachhaltig klima'],
['Sức khỏe, cân bằng','Gesundheit und Balance','sức khỏe căng thẳng cân bằng gesundheit stress balance'],
['Nhà ở, đô thị, giao thông','Wohnen, Stadt, Verkehr','đô thị nhà ở giao thông stadt wohnen verkehr miete'],
['Giáo dục, học suốt đời','Bildung und lebenslanges Lernen','giáo dục học tập bildung lernen schule universität'],
['Truyền thông, tin giả, mạng xã hội','Medien, Fake News, soziale Netzwerke','tin giả truyền thông mạng medien fake news internet'],
['Kinh tế, tiêu dùng, tài chính cá nhân','Wirtschaft, Konsum, persönliche Finanzen','kinh tế tài chính tiêu dùng wirtschaft finanzen konsum'],
['Xã hội, nhập cư, hội nhập','Gesellschaft, Migration, Integration','nhập cư hội nhập xã hội migration integration gesellschaft'],
['Văn hóa, du lịch, bản sắc','Kultur, Tourismus, Identität','văn hóa du lịch bản sắc kultur tourismus identität'],
['Khoa học, đổi mới','Wissenschaft und Innovation','khoa học nghiên cứu đổi mới wissenschaft forschung innovation'],
['Pháp luật, quyền lao động','Recht und Arbeitsrecht','pháp luật quyền lao động recht arbeitsrecht gesetz'],
['Thuyết trình, họp, xung đột','Präsentation, Meeting, Konflikt','thuyết trình họp xung đột präsentation meeting konflikt'],
],
C1: [
['Lãnh đạo, quản lý, văn hóa doanh nghiệp','Führung, Management, Unternehmenskultur','lãnh đạo quản lý doanh nghiệp führung management unternehmen'],
['Chiến lược nghề, phát triển bản thân','Karrierestrategie und Selbstentwicklung','chiến lược nghề phát triển karriere strategie entwicklung'],
['Tự động hóa, robot, nhà máy thông minh','Automatisierung, Roboter, Smart Factory','robot nhà máy thông minh automatisierung roboter fabrik'],
['Chất lượng, tiêu chuẩn, quản trị rủi ro','Qualität, Standards, Risikomanagement','tiêu chuẩn rủi ro chất lượng standard risiko qualität'],
['An toàn nâng cao, trách nhiệm pháp lý','Arbeitssicherheit und Haftung','trách nhiệm pháp lý an toàn haftung sicherheit verantwortung'],
['Ẩm thực, dinh dưỡng, quản trị bếp','Kulinarik, Ernährung, Küchenmanagement','ẩm thực dinh dưỡng bếp ernährung küche lebensmittel'],
['Du lịch, khách sạn, trải nghiệm khách','Tourismus, Hotel, Gästeerlebnis','trải nghiệm khách du lịch hotel gast tourismus erlebnis'],
['Marketing, hành vi tiêu dùng, đạo đức bán hàng','Marketing, Konsumverhalten, Verkaufsethik','marketing tiêu dùng đạo đức marketing konsum ethik'],
['Kinh tế, thị trường lao động, toàn cầu hóa','Wirtschaft, Arbeitsmarkt, Globalisierung','thị trường lao động toàn cầu arbeitsmarkt globalisierung wirtschaft'],
['Chính trị, nhà nước, chính sách xã hội','Politik, Staat, Sozialpolitik','chính trị nhà nước chính sách politik staat sozialpolitik'],
['Nhập cư, hội nhập, đa văn hóa','Migration, Integration, Multikultur','đa văn hóa hội nhập migration integration kultur'],
['Đại học, nghiên cứu','Universität und Forschung','đại học nghiên cứu học thuật universität forschung wissenschaft'],
['Y tế, lão hóa, chăm sóc','Gesundheit, Alterung, Pflege','y tế chăm sóc người già gesundheit pflege alter'],
['Môi trường, khí hậu, chuyển đổi năng lượng','Umwelt, Klima, Energiewende','khí hậu năng lượng môi trường klima energie umwelt'],
['Công nghệ số, dữ liệu, quyền riêng tư','Digitalisierung, Daten, Privatsphäre','dữ liệu riêng tư số daten privatsphäre digital'],
['Truyền thông, dư luận, thao túng thông tin','Medien, öffentliche Meinung, Manipulation','dư luận thao túng truyền thông medien meinung manipulation'],
['Tâm lý, quan hệ','Psychologie und Beziehungen','tâm lý quan hệ cảm xúc psychologie beziehung gefühl'],
['Lịch sử, ký ức','Geschichte und Erinnerung','lịch sử ký ức chiến tranh geschichte erinnerung'],
['Văn học, điện ảnh, nghệ thuật','Literatur, Film, Kunst','văn học điện ảnh nghệ thuật literatur film kunst'],
['Đạo đức, tôn giáo, triết học đời sống','Ethik, Religion, Lebensphilosophie','đạo đức tôn giáo triết học ethik religion philosophie'],
['Ngôn ngữ, phương ngữ, vùng','Sprache, Dialekte, Regionen','phương ngữ ngôn ngữ vùng dialekt sprache region'],
['Thuyết trình, tranh luận học thuật','Akademische Präsentation und Debatte','tranh luận học thuật thuyết trình debatte präsentation argument'],
],
C2: [
['Bản sắc, ngôn ngữ, quyền lực','Identität, Sprache, Macht','bản sắc quyền lực ngôn ngữ identität macht sprache'],
['Chính trị, dân chủ, truyền thông','Politik, Demokratie, Medien','dân chủ chính trị truyền thông demokratie politik medien'],
['Kinh tế toàn cầu, bất bình đẳng','Weltwirtschaft und Ungleichheit','bất bình đẳng kinh tế toàn cầu ungleichheit wirtschaft global'],
['Khoa học, công nghệ, đạo đức','Wissenschaft, Technik, Ethik','khoa học đạo đức công nghệ wissenschaft ethik technik'],
['Khí hậu, năng lượng, đô thị','Klima, Energie, Städte','khí hậu đô thị năng lượng klima stadt energie'],
['Y tế, công nghệ sinh học, đạo đức y học','Medizin, Biotechnologie, Medizinethik','y học sinh học đạo đức medizin biotechnologie ethik'],
['Giáo dục, tri thức, AI','Bildung, Wissen, KI','tri thức giáo dục trí tuệ bildung wissen intelligenz'],
['Lịch sử, ký ức, hòa giải','Geschichte, Erinnerung, Versöhnung','hòa giải lịch sử ký ức versöhnung geschichte erinnerung'],
['Văn học cổ điển, đương đại','Klassische und zeitgenössische Literatur','văn học cổ điển đương đại literatur klassisch zeitgenössisch'],
['Điện ảnh, sân khấu, phê bình','Film, Theater, Kritik','sân khấu phê bình điện ảnh theater kritik film'],
['Triết học, tôn giáo, ý nghĩa cuộc sống','Philosophie, Religion, Lebenssinn','triết học ý nghĩa cuộc sống philosophie religion sinn'],
['Tâm lý, ý thức, hành vi','Psychologie, Bewusstsein, Verhalten','ý thức hành vi tâm lý bewusstsein verhalten psychologie'],
['Pháp luật, công lý, quyền con người','Recht, Gerechtigkeit, Menschenrechte','công lý quyền con người pháp luật gerechtigkeit menschenrechte recht'],
['Quản trị, lãnh đạo, xung đột tổ chức','Management, Führung, Organisationskonflikte','quản trị lãnh đạo tổ chức führung organisation konflikt'],
['Chuyên ngành sâu của Elio','Fachvertiefung: Laser, Küche, Hotel, Verkauf','laser bếp khách sạn bán hàng chuyên ngành fach laser küche hotel verkauf'],
['Hài hước, châm biếm, chơi chữ','Humor, Ironie, Wortspiele','hài hước châm biếm chơi chữ humor ironie wortspiel'],
['Phương ngữ, khẩu ngữ, biến thể xã hội','Dialekte, Umgangssprache, Soziolekte','khẩu ngữ phương ngữ biến thể dialekt umgangssprache'],
['Diễn thuyết, tranh biện, biên tập chuyên nghiệp','Rede, Debatte, professionelles Redigieren','diễn thuyết tranh biện biên tập rede debatte redigieren'],
],
};

// Authored grammar spine: [title, rule (Vietnamese), example]. 3 nodes/topic,
// sequential by difficulty. B1: Konjunktiv II block BEFORE Passiv block (plan rule).
const GRAMMAR = {
A1: [
['Đại từ nhân xưng','ich/du/er/sie/es/wir/ihr/sie/Sie; Sie viết hoa = lịch sự.','Ich komme aus Vietnam.'],
['sein ở hiện tại','bin/bist/ist/sind/seid/sind; dùng cho nghề, quốc tịch, tính chất.','Sie ist Lehrerin.'],
['haben ở hiện tại','habe/hast/hat/haben/habt/haben; sở hữu và tuổi theo mẫu cố định.','Ich habe einen Bruder.'],
['Động từ thường hiện tại','Đuôi -e/-st/-t/-en/-t/-en; gốc kết thúc -t/-d thêm -e-: er arbeitet.','Du lernst Deutsch.'],
['Động từ đổi nguyên âm','e→i/ie, a→ä ở du/er: sprechen→spricht, fahren→fährt.','Er fährt nach Berlin.'],
['Vị trí động từ V2','Câu kể: động từ chia ở vị trí 2; trạng ngữ đầu câu thì đảo chủ ngữ.','Heute lerne ich Deutsch.'],
['Câu hỏi ja/nein','Động từ chia đứng đầu câu.','Kommst du aus Hanoi?'],
['Câu hỏi W-','wer/was/wo/woher/wohin/wann/wie/warum + V2.','Woher kommst du?'],
['Giống danh từ der/die/das','Học danh từ kèm giống; -ung/-heit/-keit/-in thường die, -chen/-lein là das.','die Wohnung, das Mädchen'],
['Mạo từ xác định Nominativ','der/die/das/die (số nhiều) cho chủ ngữ.','Der Mann arbeitet hier.'],
['Mạo từ không xác định','ein/eine/ein; phủ định kein/keine/kein.','Das ist ein Tisch.'],
['Số nhiều danh từ','-e/-er/-en/-s hoặc không đổi, có thể thêm Umlaut; học kèm từ.','die Kinder, die Bücher'],
['Akkusativ cơ bản','Tân ngữ trực tiếp: der→den, ein→einen; die/das không đổi.','Ich sehe den Mann.'],
['Phủ định nicht/kein','kein phủ định danh từ chưa xác định; nicht phủ định động từ/tính từ.','Ich habe keine Zeit.'],
['Tính từ sở hữu','mein/dein/sein/ihr/unser/euer/Ihr + đuôi như ein.','Das ist mein Handy.'],
['Giới từ nơi chốn cơ bản','in/aus/nach/zu/von/bei + cách cố định: aus/von/bei/zu + Dativ.','Ich komme aus Vietnam.'],
['Giới từ thời gian','am + thứ/ngày, um + giờ, im + tháng/mùa.','Am Montag um acht Uhr.'],
['Số đếm 0–100','eins, zwei …; 21 = einundzwanzig (đơn vị trước chục).','einundzwanzig Euro'],
['Giờ giấc','Wie viel Uhr ist es? — Es ist halb drei = 2:30.','Es ist Viertel nach acht.'],
['Modalverb können/müssen/wollen','Động từ khuyết thiếu ở V2, động từ chính nguyên thể cuối câu.','Ich kann Deutsch sprechen.'],
['möchten lịch sự','möchte = muốn (lịch sự), dùng khi gọi món/mua hàng.','Ich möchte einen Kaffee.'],
['Động từ tách được','aufstehen, einkaufen: tiền tố xuống cuối câu.','Ich stehe um sechs Uhr auf.'],
['Mệnh lệnh lịch sự','Động từ nguyên thể + Sie: Kommen Sie bitte!','Nehmen Sie bitte Platz!'],
['Mệnh lệnh thân mật','du: bỏ -st (Komm!); ihr: như hiện tại (Kommt!).','Komm bitte her!'],
['Tính từ vị ngữ','Sau sein tính từ không chia đuôi: Der Kaffee ist heiß.','Das Zimmer ist groß.'],
['so sánh cơ bản','groß–größer–am größten; gut–besser–am besten; gern–lieber.','Berlin ist größer als Hanoi.'],
['Liên từ und/aber/oder/denn','Nối hai câu chính, trật tự V2 giữ nguyên.','Ich lerne Deutsch, aber es ist schwer.'],
['Trạng từ tần suất','immer/oft/manchmal/selten/nie đứng sau động từ chia.','Ich trinke oft Tee.'],
['es gibt + Akkusativ','Có tồn tại: Es gibt einen Supermarkt hier.','Es gibt hier eine Apotheke.'],
['Chỉ định das/dieser','Das ist … giới thiệu vật; dieser/diese/dieses = này.','Dieses Zimmer ist frei.'],
['Hỏi giá và lượng','Wie viel kostet …? / Wie viele …?','Wie viel kostet das Ticket?'],
['Ngày tháng','am ersten Mai; số thứ tự der erste/zweite/dritte.','Mein Geburtstag ist am dritten Mai.'],
['Màu sắc','rot/blau/grün/gelb/schwarz/weiß; trước danh từ chia đuôi (nhận diện).','Das Auto ist rot.'],
['Cơ thể và đau','Mir tut der Kopf weh. / Ich habe Kopfschmerzen.','Mir tut der Rücken weh.'],
['Động từ đi + phương tiện','mit dem Bus/Zug/Auto fahren; zu Fuß gehen.','Ich fahre mit dem Bus zur Arbeit.'],
['wo/wohin/woher','wo = ở đâu (Dativ), wohin = đi đâu (Akkusativ), woher = từ đâu.','Wohin gehst du?'],
['Trật tự thời gian–nơi chốn','Thời gian trước nơi chốn: Ich lerne heute zu Hause.','Wir arbeiten morgen im Hotel.'],
['gern/lieber/am liebsten','gern + động từ = thích làm; lieber = thích hơn.','Ich trinke lieber Tee.'],
['viel/viele/wenig','viel + không đếm được; viele + số nhiều.','Viele Leute lernen Deutsch.'],
['man','Chủ ngữ chung chung: Hier spricht man Deutsch.','Man darf hier nicht rauchen.'],
['Động từ phản thân cơ bản','sich freuen/waschen: ich freue mich, du freust dich.','Ich wasche mich.'],
['Quá khứ war/hatte','Präteritum của sein/haben dùng ngay ở A1: war, hatte.','Gestern war ich krank.'],
['Tương lai gần với hiện tại','Hiện tại + trạng từ thời gian: Morgen fahre ich nach Berlin.','Nächste Woche beginnt der Kurs.'],
['Câu cảm thán và chào hỏi','Guten Morgen! Wie geht es Ihnen? — Danke, gut.','Freut mich, Sie kennenzulernen!'],
['Xin nhắc lại lịch sự','Wie bitte? / Können Sie das bitte wiederholen? (công thức).','Entschuldigung, wie bitte?'],
['Đuôi tính từ nhận diện','Sau der: -e/-en; sau ein: -er/-e/-es (chỉ nhận diện ở A1).','ein großer Tisch, der große Tisch'],
['Giới từ für/ohne/gegen + Akkusativ','für mich, ohne dich, gegen den Wind.','Das Geschenk ist für dich.'],
['Chia động từ -eln/-ern','sammeln→ich sammle; wandern→wir wandern.','Ich sammle Briefmarken.'],
],
A2: [
['Perfekt với haben','haben + Partizip II cuối câu: Ich habe Deutsch gelernt.','Ich habe gestern gearbeitet.'],
['Perfekt với sein','Động từ chuyển động/thay đổi trạng thái: ist gefahren/gegangen.','Wir sind nach Hause gegangen.'],
['Partizip II động từ yếu','ge- + gốc + -t: gemacht, gelernt; -ieren không ge-: studiert.','Er hat in Hanoi studiert.'],
['Partizip II động từ mạnh','ge- + gốc đổi + -en: getrunken, gesehen; học theo cụm.','Ich habe einen Film gesehen.'],
['Động từ tách ở Perfekt','eingekauft, aufgestanden: ge- nằm giữa tiền tố và gốc.','Sie ist früh aufgestanden.'],
['Präteritum sein/haben/modal','war/hatte/konnte/musste/wollte dùng trong kể chuyện.','Ich musste gestern arbeiten.'],
['Dativ: mạo từ','dem/der/dem/den + -n ở danh từ số nhiều.','Ich helfe dem Mann.'],
['Động từ + Dativ','helfen/danken/gefallen/gehören + Dativ.','Das Buch gehört mir.'],
['Đại từ Dativ','mir/dir/ihm/ihr/uns/euch/ihnen/Ihnen.','Kannst du mir helfen?'],
['Động từ hai tân ngữ','Người Dativ trước vật Akkusativ: Ich gebe dem Kind das Buch.','Sie zeigt mir das Zimmer.'],
['Giới từ + Dativ','aus/bei/mit/nach/seit/von/zu luôn + Dativ.','Seit einem Jahr lerne ich Deutsch.'],
['Wechselpräpositionen','in/an/auf/über/unter/vor/hinter/neben/zwischen: vị trí Dativ, hướng Akkusativ.','Das Buch liegt auf dem Tisch.'],
['Đặt vật: legen/stellen/hängen','legen/stellen + Akkusativ (hướng); liegen/stehen + Dativ (vị trí).','Ich stelle die Flasche auf den Tisch.'],
['Mệnh đề weil','weil + động từ cuối câu: …, weil ich müde bin.','Ich bleibe zu Hause, weil ich krank bin.'],
['Mệnh đề dass','dass + động từ cuối: Ich glaube, dass er kommt.','Sie sagt, dass sie keine Zeit hat.'],
['Mệnh đề wenn','wenn = khi/nếu (hiện tại, tương lai, lặp lại).','Wenn es regnet, bleibe ich zu Hause.'],
['Mệnh đề als','als = khi (một lần trong quá khứ).','Als ich ein Kind war, wohnte ich in Thanh Hoa.'],
['Mệnh đề ob','ob = liệu có … không, câu hỏi gián tiếp ja/nein.','Ich weiß nicht, ob er kommt.'],
['Liên từ deshalb/trotzdem','Trạng từ nối: deshalb/trotzdem + đảo V2.','Es regnet, deshalb bleibe ich zu Hause.'],
['So sánh đầy đủ','als cho hơn, wie cho bằng: größer als, so groß wie.','Mein Bruder ist größer als ich.'],
['Superlativ trước danh từ','der größte/die beste + danh từ.','Das ist das beste Hotel der Stadt.'],
['Tính từ đuôi sau der','Nominativ -e, còn lại -en (số nhiều luôn -en).','mit dem großen Tisch'],
['Tính từ đuôi sau ein','ein großer Tisch, eine große Stadt, ein großes Zimmer.','Ich suche eine günstige Wohnung.'],
['Tính từ không mạo từ','Đuôi như mạo từ xác định: kaltes Wasser, frisches Brot.','Ich trinke kaltes Wasser.'],
['Modalverb quá khứ','musste/konnte/wollte/durfte/sollte ở Präteritum.','Wir durften nicht rauchen.'],
['sollen và lời khuyên','Du solltest zum Arzt gehen = bạn nên đi khám.','Du solltest mehr schlafen.'],
['dürfen/müssen phủ định','nicht dürfen = không được phép; nicht müssen = không cần.','Hier darf man nicht parken.'],
['Phản thân Akkusativ/Dativ','Ich wasche mich / Ich wasche mir die Hände.','Er zieht sich schnell an.'],
['Động từ phản thân + giới từ','sich freuen auf/über, sich interessieren für.','Ich freue mich auf das Wochenende.'],
['Câu hỏi gián tiếp lịch sự','Können Sie mir sagen, wo der Bahnhof ist?','Wissen Sie, wann der Zug fährt?'],
['würden/könnten công thức lịch sự','Könnten Sie mir helfen? Würden Sie bitte …? (chưa học hệ Konjunktiv II).','Könnten Sie das bitte wiederholen?'],
['Giới từ thời gian vor/nach/seit/bis','vor einem Jahr, nach der Arbeit, seit gestern, bis morgen.','Nach der Arbeit gehe ich einkaufen.'],
['Ngày tháng đầy đủ','am 3. Mai 2027 đọc: am dritten Mai zweitausendsiebenundzwanzig.','Der Kurs beginnt am ersten September.'],
['Số thứ tự và tầng','der erste/zweite Stock; im dritten Stock.','Die Wohnung ist im zweiten Stock.'],
['Mệnh lệnh phản thân','Setz dich! / Setzen Sie sich!','Zieh dich warm an!'],
['lassen cơ bản','lassen + nguyên thể: Ich lasse das Auto reparieren.','Sie lässt sich die Haare schneiden.'],
['Động từ + zu cơ bản','versuchen/vergessen/beginnen + zu + nguyên thể.','Ich versuche, jeden Tag zu lernen.'],
['um … zu chỉ mục đích','Ich lerne Deutsch, um in Deutschland zu arbeiten.','Er spart Geld, um ein Auto zu kaufen.'],
['Trật tự tân ngữ đại từ','Akkusativ đại từ trước Dativ: Ich gebe es ihm.','Kannst du es mir zeigen?'],
['nicht … sondern','Không phải … mà là …: Nicht Kaffee, sondern Tee.','Er kommt nicht aus China, sondern aus Vietnam.'],
['sowohl … als auch','Cả … lẫn …: sowohl Deutsch als auch Englisch.','Sie spricht sowohl Deutsch als auch Englisch.'],
['entweder … oder','Hoặc … hoặc …','Entweder wir fahren heute oder morgen.'],
['zwar … aber','Tuy … nhưng …','Das Zimmer ist zwar klein, aber hell.'],
['Trạng từ chỉ hướng hin/her','Komm her! Geh hin! herein/hinaus.','Kommen Sie bitte herein!'],
['Động từ tiền tố không tách','be-/er-/ver-/ent- không tách, Partizip không ge-: bekommen, verstanden.','Ich habe alles verstanden.'],
['Danh từ hóa cơ bản','das Essen, das Lernen: động từ nguyên thể viết hoa thành danh từ giống das.','Das Lernen macht Spaß.'],
['Genitiv nhận diện','des Mannes, der Frau, des Kindes: của ai/cái gì.','Das ist das Auto meines Vaters.'],
['Giới từ wegen/trotz nhận diện','wegen des Wetters, trotz des Regens (+ Genitiv).','Wegen des Wetters bleiben wir zu Hause.'],
['Câu ước đơn giản','Ich hätte gern … / Ich würde gern … (công thức).','Ich hätte gern ein Glas Wasser.'],
['So sánh với immer + Komparativ','immer besser/größer = ngày càng …','Dein Deutsch wird immer besser.'],
['je … desto nhận diện','Je mehr ich lerne, desto besser spreche ich.','Je früher, desto besser.'],
['Kể chuyện: zuerst/dann/danach','Từ nối trình tự khi kể quá khứ.','Zuerst habe ich gefrühstückt, dann bin ich zur Arbeit gefahren.'],
['Hỏi và trả lời về sức khỏe','Was fehlt Ihnen? — Ich habe Fieber und Husten.','Seit wann haben Sie Schmerzen?'],
['Đặt hẹn lịch sự','Passt Ihnen Montag um zehn Uhr? — Ja, das passt mir gut.','Können wir den Termin verschieben?'],
],
B1: [
['Hoàn thiện hệ cách','Nominativ/Akkusativ/Dativ/Genitiv: chọn cách theo động từ và giới từ.','Ich danke dem Lehrer für seine Hilfe.'],
['Genitiv chủ động cơ bản','des/der + đuôi -s/-es ở danh từ giống đực/trung.','Die Farbe des Autos ist rot.'],
['Đuôi tính từ đầy đủ','Ba bảng: sau der, sau ein, không mạo từ; số nhiều -en sau der/die.','mit einem kleinen Kind, mit kleinen Kindern'],
['n-Deklination nhận diện','der Student/den Studenten, der Kollege, der Kunde, der Name.','Ich frage den Kollegen.'],
['Mệnh đề quan hệ Nominativ/Akkusativ','der/die/das + động từ cuối: der Mann, der dort steht.','Das ist die Frau, die ich gestern gesehen habe.'],
['Mệnh đề quan hệ Dativ','dem/der/denen: die Kollegen, denen ich geholfen habe.','Der Freund, dem ich vertraue, wohnt in Berlin.'],
['Câu hỏi gián tiếp đầy đủ','W- + động từ cuối; ob cho ja/nein.','Er fragt, ob ich morgen Zeit habe.'],
['Động từ + zu nâng cao','hoffen/planen/vergessen + zu; tách được: anzurufen.','Ich habe vergessen, ihn anzurufen.'],
['um/ohne/statt … zu','ohne zu fragen, statt zu warten: không/mà thay vì.','Er ging, ohne ein Wort zu sagen.'],
['Präteritum văn viết','Động từ mạnh: ging, kam, sah, sprach trong văn kể.','Er kam spät nach Hause und ging sofort ins Bett.'],
['Plusquamperfekt','hatte/war + Partizip II: việc xảy ra trước một mốc quá khứ.','Nachdem er gegessen hatte, ging er spazieren.'],
['Mệnh đề nachdem/bevor','nachdem + Plusquamperfekt; bevor + hiện tại/quá khứ.','Bevor ich gehe, rufe ich dich an.'],
['Futur I','werden + nguyên thể: kế hoạch và dự đoán.','Nächstes Jahr werde ich in Deutschland arbeiten.'],
['Động từ + giới từ cố định','warten auf + Akk, denken an + Akk, sich freuen über + Akk.','Ich warte auf den Bus.'],
['da-/wo- compounds','darauf, davon, worauf, wovon thay giới từ + vật.','Worauf wartest du? — Darauf.'],
['Liên từ hai thành phần','nicht nur … sondern auch; weder … noch; je … desto.','Er spricht weder Deutsch noch Englisch.'],
['Cấu tạo từ: tiền tố/hậu tố','-ung/-heit/-keit/-lich/-bar/-los đổi loại và nghĩa từ.','die Sicherheit, machbar, arbeitslos'],
['Danh từ ghép','Từ cuối quyết định giống: der Arbeitsplatz, die Sicherheitsvorschrift.','die Laserschneidanlage'],
['Konjunktiv II: würde + nguyên thể','Ước muốn/đề xuất lịch sự: Ich würde gern in Deutschland arbeiten.','Würden Sie mir bitte helfen?'],
['Konjunktiv II: hätte/wäre/könnte','hätte gern, wäre froh, könnte helfen: dạng riêng của haben/sein/modal.','Wenn ich Zeit hätte, würde ich mehr lernen.'],
['Konjunktiv II: điều kiện không thật','Wenn ich reich wäre, würde ich ein Haus kaufen.','An deiner Stelle würde ich mich bewerben.'],
['Konjunktiv II: lời khuyên','sollte + nguyên thể: Du solltest dich bewerben.','Sie sollten pünktlich kommen.'],
['Konjunktiv II: yêu cầu lịch sự','Könnten/Würden Sie bitte …? lịch sự hơn mệnh lệnh.','Könnten Sie die Tür bitte schließen?'],
['Konjunktiv II quá khứ nhận diện','hätte/wäre + Partizip II: Ich hätte gern geholfen.','Das wäre nicht nötig gewesen.'],
['Passiv hiện tại','werden + Partizip II: Das Zimmer wird jeden Tag gereinigt.','Die Maschine wird geprüft.'],
['Passiv quá khứ','wurde + Partizip II; Perfekt: ist … worden.','Der Fehler wurde gestern behoben.'],
['Passiv với modal','muss geprüft werden; darf nicht benutzt werden.','Die Schutzausrüstung muss getragen werden.'],
['Passiv: von/durch','von + người thực hiện, durch + phương tiện/nguyên nhân.','Das Zimmer wird von der Kollegin gereinigt.'],
['Thay Passiv bằng man','Man reinigt das Zimmer täglich = chủ động chung chung.','Man darf hier nicht rauchen.'],
['Trạng thái bị động Zustandspassiv','sein + Partizip II: Die Tür ist geschlossen (kết quả).','Das Fenster ist geöffnet.'],
['Liên từ nguyên nhân da/weil','da đứng đầu câu cho lý do đã biết; weil trả lời warum.','Da ich krank bin, bleibe ich zu Hause.'],
['Liên từ nhượng bộ obwohl/trotzdem','obwohl + động từ cuối; trotzdem + đảo.','Obwohl es regnet, gehen wir spazieren.'],
['Liên từ mục đích damit','damit + động từ cuối khi hai chủ ngữ khác nhau.','Ich spreche langsam, damit du mich verstehst.'],
['Liên từ thời gian während/bis/seitdem','während = trong khi; bis = cho đến khi; seitdem = từ khi.','Während ich arbeite, höre ich Musik.'],
['so … dass / zu … um zu','so müde, dass …; zu müde, um zu arbeiten.','Er ist zu müde, um weiterzuarbeiten.'],
['als ob nhận diện','als ob + Konjunktiv II: Er tut so, als ob er alles wüsste.','Sie spricht, als ob sie aus Deutschland käme.'],
['Đại từ bất định man/jemand/niemand','jemand/niemand/alle/keiner chia như mạo từ xác định.','Hat jemand meinen Schlüssel gesehen?'],
['Tính từ + giới từ','stolz auf, zufrieden mit, interessiert an, verantwortlich für.','Ich bin für diese Maschine verantwortlich.'],
['Danh từ + giới từ','Angst vor, Lust auf, Interesse an, Grund für.','Ich habe Lust auf einen Kaffee.'],
['Vị trí nicht nâng cao','nicht trước thành phần phủ định; nicht … sondern.','Ich fahre nicht heute, sondern morgen.'],
['Trật tự thông tin TeKaMoLo','Thời gian–Nguyên nhân–Cách thức–Nơi chốn trong câu giữa.','Ich fahre morgen wegen der Arbeit mit dem Zug nach Berlin.'],
['Động từ phản thân + Akkusativ vật','sich etwas merken/ansehen/vorstellen.','Ich kann mir die Wörter nicht merken.'],
['lassen + nguyên thể nâng cao','nhờ/để ai làm: Ich lasse die Maschine prüfen.','Lass mich das machen!'],
['Modalverb suy luận','muss/kann/dürfte + nguyên thể: Er muss krank sein.','Das kann nicht stimmen.'],
['brauchen + zu phủ định','Du brauchst nicht zu kommen = không cần đến.','Sie brauchen das nicht zu machen.'],
['Câu mệnh lệnh gián tiếp','Er sagt, ich soll pünktlich kommen.','Der Chef sagt, wir sollen die Maschine prüfen.'],
['Tường thuật cơ bản','Er sagt, dass er morgen kommt / Er sagt, er komme morgen (nhận diện).','Sie sagt, sie habe keine Zeit.'],
['Partizip I/II làm tính từ','der arbeitende Mann; das geprüfte Gerät.','die gereinigten Zimmer'],
['So sánh kép','je … desto đầy đủ với đảo ở vế desto.','Je mehr du übst, desto sicherer wirst du.'],
['Họ từ: động từ→danh từ','arbeiten→die Arbeit; sich bewerben→die Bewerbung.','die Bewerbung um eine Stelle'],
['Giới từ Genitiv thông dụng','während/außerhalb/innerhalb/statt/wegen/trotz + Genitiv.','Während der Schicht darf man nicht telefonieren.'],
['Câu hỏi đuôi và xác nhận','…, oder? / …, nicht wahr?','Du kommst morgen, oder?'],
['Động từ tách + mệnh đề phụ','…, weil ich um sechs Uhr aufstehe (tiền tố gắn lại).','Ich bin müde, weil ich früh aufgestanden bin.'],
['Perfekt của modal + nguyên thể','Ich habe arbeiten müssen (Ersatzinfinitiv).','Er hat nicht kommen können.'],
['werden: trở thành / tương lai / bị động','Er wird Lehrer. / Er wird kommen. / Das wird gemacht.','Es wird langsam dunkel.'],
['Trạng từ chỉ mức độ','ziemlich/recht/ganz/besonders/kaum trước tính từ.','Das ist ziemlich schwierig.'],
['Cụm cố định công việc','Bescheid geben, sich melden, zuständig sein für.','Geben Sie mir bitte Bescheid.'],
['Viết email trang trọng','Sehr geehrte Damen und Herren, … Mit freundlichen Grüßen.','Ich freue mich auf Ihre Rückmeldung.'],
['Ý kiến và đề xuất B1','Meiner Meinung nach … / Ich schlage vor, dass …','Meiner Meinung nach ist Sicherheit am wichtigsten.'],
['Kể kinh nghiệm phỏng vấn','Zuerst habe ich …, danach …; dadurch habe ich gelernt …','Dadurch habe ich gelernt, sorgfältig zu arbeiten.'],
],
B2: [
['Genitiv chủ động đầy đủ','Mọi giới từ Genitiv và danh từ hóa: wegen des schlechten Wetters.','Trotz der hohen Kosten wurde das Projekt fortgesetzt.'],
['Mệnh đề quan hệ + giới từ','die Maschine, mit der wir arbeiten; der Kollege, auf den ich warte.','Das ist das Gerät, für das ich verantwortlich bin.'],
['Mệnh đề quan hệ Genitiv','dessen/deren: der Mann, dessen Auto kaputt ist.','Die Firma, deren Produkte bekannt sind, wächst.'],
['was/wo trong mệnh đề quan hệ','Alles, was ich weiß; der Ort, wo ich geboren wurde.','Das ist etwas, was mich interessiert.'],
['Rút gọn Partizip','die gestern geprüfte Maschine = die Maschine, die gestern geprüft wurde.','die in Deutschland hergestellten Produkte'],
['Passiv mọi thì','wird/wurde/ist … worden/wird … werden + modal.','Die Anlage wird morgen gewartet werden.'],
['Cách thay Passiv','sich lassen + nguyên thể; -bar; sein + zu.','Der Fehler lässt sich leicht beheben.'],
['Passiv vô nhân xưng','Es wird hier nicht geraucht. / Hier wird gearbeitet.','In der Werkstatt wird nicht gegessen.'],
['Konjunktiv II quá khứ đầy đủ','hätte/wäre + Partizip II cho tiếc nuối, điều kiện quá khứ.','Wenn ich früher gelernt hätte, wäre ich jetzt sicherer.'],
['Điều kiện hỗn hợp','Quá khứ→hiện tại: Wenn ich den Job bekommen hätte, wäre ich jetzt in Berlin.','Hätte ich mehr Zeit, wäre ich gestern gekommen.'],
['Konjunktiv I tường thuật','er sei/habe/komme trong báo chí và tường thuật trang trọng.','Der Minister sagte, die Lage sei stabil.'],
['Nominalisierung','Động từ/tính từ → danh từ: die Prüfung der Maschine statt die Maschine prüfen.','Die Einhaltung der Vorschriften ist Pflicht.'],
['Verbalisierung','Danh từ → động từ khi viết lại: zur Anwendung kommen → angewendet werden.','Die Regel kommt zur Anwendung.'],
['Funktionsverbgefüge','eine Entscheidung treffen, in Frage kommen, zur Verfügung stehen.','Die Daten stehen zur Verfügung.'],
['Collocation giới từ nâng cao','Verantwortung für übernehmen; Wert auf legen; Rücksicht auf nehmen.','Wir legen Wert auf Qualität.'],
['Liên từ lập luận','folglich, dennoch, hingegen, vielmehr, insofern, zumal.','Die Kosten steigen; folglich müssen wir sparen.'],
['Trật tự thông tin và nhấn mạnh','Đưa thành phần cần nhấn lên đầu; es là chủ ngữ giả.','Gerade die Sicherheit ist entscheidend.'],
['Vị trí nicht và phủ định phạm vi','nicht alle ≠ alle nicht; kein einziges.','Nicht alle Kollegen waren einverstanden.'],
['Modalpartikeln','doch, ja, eben, halt, mal, eigentlich đổi sắc thái khẩu ngữ.','Das ist doch kein Problem!'],
['Họ từ và tiền tố nghĩa','ver-/be-/er-/ent-/zer- đổi nghĩa động từ có hệ thống.','verstehen, bestehen, entstehen, zerstören'],
['Động từ + Dativ/Akkusativ phân biệt','folgen + Dativ; fragen + Akkusativ; antworten + Dativ.','Folgen Sie mir bitte.'],
['Giới từ hai cách trừu tượng','an etwas denken (Akk) vs an der Wand hängen (Dat).','Ich denke an meine Zukunft.'],
['Câu hỏi gián tiếp trang trọng','Ob und wann …; W- + zu nguyên thể: Ich weiß nicht, was ich tun soll.','Er fragte, wie das Problem zu lösen sei.'],
['zu + Partizip I','die zu prüfende Maschine = máy cần được kiểm tra.','die einzuhaltenden Vorschriften'],
['Partizip mở rộng nhiều thành phần','die von den Technikern gestern sorgfältig geprüfte Anlage.','die seit Jahren in der Region tätige Firma'],
['Tính từ đuôi danh từ yếu','der Kollege/dem Kollegen; der Kunde, der Experte, der Zeuge.','Ich spreche mit dem neuen Kollegen.'],
['Danh từ giống từ vay mượn','das Problem, die Maschine, der Computer, das Hotel.','das System, die Methode'],
['Số và đo lường','zwei Meter breit; 3,5 Prozent; ein Drittel der Belegschaft.','Die Platte ist fünf Millimeter dick.'],
['So sánh và tỉ lệ','doppelt so groß wie; umso … je …; im Vergleich zu.','Im Vergleich zum Vorjahr stiegen die Kosten.'],
['Trạng từ liên kết văn bản','zunächst, anschließend, abschließend, im Gegensatz dazu.','Zunächst prüfen wir die Maschine, anschließend dokumentieren wir.'],
['Hedging học thuật','vermutlich, tendenziell, in der Regel, lässt sich sagen.','Die Daten deuten darauf hin, dass …'],
['Tường thuật đầy đủ','Konjunktiv I + chuyển đại từ/thời gian: Er sagte, er komme morgen.','Sie erklärte, sie habe den Fehler bereits behoben.'],
['Câu điều kiện không wenn','Hätte ich Zeit, würde ich helfen. (đảo động từ)','Sollte es regnen, fällt das Fest aus.'],
['als/wenn/wann phân biệt','als quá khứ một lần; wenn điều kiện/lặp; wann hỏi thời gian.','Wann beginnt die Schicht?'],
['während: thời gian và tương phản','Während er arbeitet, ruht sie sich aus. (cả hai nghĩa)','Während die Kosten steigen, sinken die Einnahmen.'],
['indem/dadurch, dass','chỉ cách thức: Man spart Energie, indem man …','Dadurch, dass wir prüfen, vermeiden wir Fehler.'],
['sodass / so … dass','kết quả: Er sprach leise, sodass ihn niemand verstand.','Die Maschine war so laut, dass wir schreien mussten.'],
['anstatt/ohne + dass','khi khác chủ ngữ: Er ging, ohne dass jemand es bemerkte.','Sie half, anstatt dass sie wartete.'],
['Động từ phản thân giả','sich öffnen/schließen: Die Tür öffnet sich.','Das Problem löst sich von selbst.'],
['es + động từ cố định','es geht um, es handelt sich um, es kommt darauf an.','Es kommt auf die Qualität an.'],
['Cụm danh từ phức tạp','die für die Sicherheit verantwortlichen Mitarbeiter.','ein für den Export bestimmtes Produkt'],
['Chia tính từ số nhiều không mạo từ','mit kleinen Kindern; bei hohen Temperaturen.','bei niedrigen Kosten'],
['Giới từ + đại từ chỉ định','darüber hinaus, davon abgesehen, demzufolge.','Darüber hinaus sinken die Kosten.'],
['Câu chen và dấu phẩy','Mệnh đề phụ, cụm nguyên thể mở rộng luôn có dấu phẩy.','Die Maschine, die gestern geprüft wurde, läuft wieder.'],
['Nguyên thể mở rộng có dấu phẩy','Er versprach, die Arbeit bis Freitag zu erledigen.','Sie bat mich, ihr zu helfen.'],
['Modalverb + Perfekt suy luận','Er muss den Fehler bemerkt haben.','Sie dürfte schon angekommen sein.'],
['werden + Partizip suy luận','Er wird wohl krank sein.','Das wird schon stimmen.'],
['Thì trong tường thuật','Hiện tại→Konjunktiv I; quá khứ→sei/habe + Partizip.','Er sagte, er habe den Bericht gelesen.'],
['Register: thư trang trọng B2','Bezug nehmend auf …; Ich bitte um Verständnis.','Für Rückfragen stehe ich gern zur Verfügung.'],
['Tranh luận: nhượng bộ và phản biện','Zwar …, jedoch …; Einerseits …, andererseits …','Einerseits spart es Zeit, andererseits kostet es mehr.'],
['Mô tả quy trình kỹ thuật','Zuerst wird …, anschließend wird … geprüft.','Das Material wird eingespannt und dann geschnitten.'],
['Báo cáo sự cố B2','Am … kam es zu …; Ursache war …; Maßnahmen: …','Es kam zu einer Störung an der Anlage.'],
['Đàm phán điều kiện','Unter der Bedingung, dass …; Vorausgesetzt, …','Vorausgesetzt, die Qualität stimmt, bestellen wir mehr.'],
['Khiếu nại lịch sự mà chắc','Leider musste ich feststellen, dass …; Ich erwarte …','Ich bitte um eine schnelle Lösung.'],
['Phỏng vấn B2: thành tích','In meiner früheren Tätigkeit war ich verantwortlich für …','Dadurch konnte ich die Fehlerquote senken.'],
['Từ nối nguyên nhân nâng cao','aufgrund, infolge, angesichts, mangels + Genitiv.','Aufgrund der hohen Nachfrage erweitern wir die Produktion.'],
['Mục đích và hệ quả danh từ','zum Zweck, mit dem Ziel, als Folge.','Mit dem Ziel, Kosten zu senken, …'],
['Phân biệt scheinbar/anscheinend','anscheinend = có vẻ thật; scheinbar = chỉ bề ngoài.','Er ist anscheinend krank.'],
['Tính từ -bar/-lich/-sam/-haft','machbar, lesbar, sparsam, fehlerhaft.','Die Anleitung ist gut lesbar.'],
['Động từ tiền tố tách nghĩa bóng','aufgeben, ankommen auf, ausgehen von.','Es kommt auf die Vorbereitung an.'],
['Cụm cố định họp','zur Tagesordnung übergehen; einen Punkt ansprechen.','Lassen Sie uns zum nächsten Punkt übergehen.'],
['Câu hỏi tu từ và nhấn mạnh','Wer hätte das gedacht?','Das ist doch wohl klar!'],
['Giảm nhẹ và lịch sự gián tiếp','Ich wollte nur fragen, ob …; Wäre es möglich, …?','Wäre es möglich, den Termin zu verschieben?'],
['Tóm tắt ý người khác','Zusammenfassend lässt sich sagen, dass …','Der Autor vertritt die Ansicht, dass …'],
['Đồ thị và số liệu','Der Anteil stieg von … auf …; im Vergleich dazu …','Die Zahl der Beschäftigten nahm um fünf Prozent zu.'],
['Họ từ nghề nghiệp','der Techniker, die Wartung, wartungsfrei, die Störungsmeldung.','die regelmäßige Wartung der Anlage'],
],
C1: [
['Hệ cách và đuôi tính từ tinh vi','Mọi tổ hợp mạo từ–tính từ–danh từ kể cả Genitiv số nhiều.','die Interessen der betroffenen Mitarbeiter'],
['n-Deklination đầy đủ','der Mensch, der Herr (des Herrn), der Name (des Namens).','die Rechte des Menschen'],
['Danh từ yếu và giống vay mượn','der Automat, das Thema (die Themen), die Firma (die Firmen).','die Themen der Konferenz'],
['Từ ghép dài và trọng âm','Arbeitssicherheitsvorschriften: trọng âm ở thành phần đầu.','die Laserschneidanlagenwartung'],
['Partizip làm tính từ mở rộng','die seit Jahren erfolgreich am Markt tätige Firma.','die von Experten entwickelte Methode'],
['Konjunktiv I/II tường thuật mỉa mai','Er behauptete, er habe alles gewusst — was kaum stimmen dürfte.','Sie meinte, das sei doch ganz einfach.'],
['Konjunktiv II yêu cầu gián tiếp','Ich wäre Ihnen dankbar, wenn Sie … könnten.','Es wäre schön, wenn Sie sich melden würden.'],
['Passiv hành chính/khoa học','Es wird davon ausgegangen, dass …; Dem Antrag wird stattgegeben.','Die Daten wurden anonymisiert ausgewertet.'],
['Nominalstil học thuật','Die Durchführung der Prüfung erfolgt durch …','Nach Abschluss der Wartung wird die Anlage freigegeben.'],
['Modalpartikeln sắc thái','ja/doch/eben/halt/schon/wohl trong khẩu ngữ tự nhiên.','Das wird schon klappen.'],
['Thành ngữ thông dụng','ins Wasser fallen, auf dem Schlauch stehen, Daumen drücken.','Der Plan ist ins Wasser gefallen.'],
['Collocation trừu tượng','eine Rolle spielen, in Betracht ziehen, Ausdruck verleihen.','Sicherheit spielt eine entscheidende Rolle.'],
['Liên kết văn bản nâng cao','demgegenüber, nichtsdestotrotz, gleichwohl, insofern als.','Gleichwohl bleibt das Risiko bestehen.'],
['Register: khẩu ngữ–trang trọng','kriegen→bekommen→erhalten; gucken→sehen→betrachten.','Die Unterlagen wurden mir übermittelt.'],
['Câu dài nhiều tầng','Mệnh đề phụ lồng nhau vẫn giữ động từ cuối từng tầng.','Er sagte, dass er glaube, dass die Maschine, die gestern geprüft wurde, wieder laufe.'],
['Đảo ngữ nhấn mạnh','Nur so lässt sich das Problem lösen.','Kaum war er da, begann die Besprechung.'],
['es-cleft và nhấn trọng tâm','Es ist die Sicherheit, die zählt.','Was zählt, ist die Qualität.'],
['Tỉnh lược trong văn viết','Je früher, desto besser; wenn möglich, …','Falls nötig, melden Sie sich bitte.'],
['Động từ + Genitiv','sich einer Sache bewusst sein; einer Sache bedürfen.','Er ist sich der Verantwortung bewusst.'],
['Giới từ Genitiv hiếm','kraft, laut, zufolge (Dativ), gemäß (Dativ).','Laut Bericht stiegen die Kosten.'],
['Tính từ + Genitiv/Dativ','fähig zu, bereit zu, ähnlich + Dativ, bewusst + Genitiv.','Das Ergebnis ist dem Vorjahr ähnlich.'],
['Danh từ hóa tính từ','das Neue, im Allgemeinen, des Weiteren.','Im Allgemeinen gilt diese Regel.'],
['So sánh thành ngữ','so schnell wie möglich; je nach Bedarf.','Je nach Material ändern sich die Parameter.'],
['Câu điều kiện trang trọng','Sollte sich herausstellen, dass …, so …','Wäre dem so, müssten wir handeln.'],
['Ước không thật hiện tại/quá khứ','Wenn ich doch nur mehr Zeit hätte! / Hätte ich doch …!','Wenn ich das nur gewusst hätte!'],
['Tường thuật suy nghĩ','Er fragte sich, ob er richtig gehandelt habe.','Sie überlegte, wie sie reagieren solle.'],
['Hedging và lập trường','meines Erachtens, arguably: Es lässt sich argumentieren, dass …','Meines Erachtens überwiegen die Vorteile.'],
['Trích dẫn và nguồn','Laut einer Studie …; Wie der Autor betont, …','Wie bereits erwähnt, sinken die Kosten.'],
['Diễn ngôn tranh luận','These–Begründung–Beispiel–Folgerung.','Daraus folgt, dass weitere Maßnahmen nötig sind.'],
['Từ nối nhượng bộ nâng cao','obgleich, wenngleich, selbst wenn, auch wenn.','Wenngleich die Kosten hoch sind, lohnt sich die Investition.'],
['Nguyên nhân–hệ quả tinh vi','infolge, aufgrund, dank, aus Mangel an.','Dank der neuen Anlage sank die Fehlerquote.'],
['Mục đích trang trọng','zwecks, um … willen, in der Absicht.','Zwecks Kostenreduzierung wurde der Prozess geändert.'],
['Động từ tiền tố nghĩa học thuật','hervorheben, zugrunde liegen, ausgehen von, beruhen auf.','Der Bericht hebt die Risiken hervor.'],
['Cụm danh từ + Genitiv chuỗi','die Auswertung der Ergebnisse der Untersuchung der Anlage.','die Verantwortung der Leitung des Unternehmens'],
['Tính từ đuôi sau số lượng','viele neue Mitarbeiter; einige wenige Ausnahmen.','mit einigen wenigen Ausnahmen'],
['Đại từ chỉ định derselbe/derjenige','derselbe Fehler; diejenigen, die …','Es ist derselbe Fehler wie gestern.'],
['Câu hỏi gián tiếp danh từ hóa','die Frage, ob/wie/warum …','Die Frage, ob sich das lohnt, bleibt offen.'],
['Nguyên thể danh từ hóa + Genitiv','das Einhalten der Vorschriften; beim Prüfen der Maschine.','Beim Prüfen der Maschine fiel der Fehler auf.'],
['Passiv + modal + Perfekt','Die Maschine hätte geprüft werden müssen.','Das hätte vermieden werden können.'],
['Konjunktiv II + Passiv','Das Problem wäre lösbar gewesen.','Die Anlage müsste gewartet werden.'],
['Suy luận mức độ chắc chắn','muss/könnte/dürfte/mag + Perfekt nguyên thể.','Er mag es vergessen haben.'],
['Trạng từ đánh giá','erfreulicherweise, bedauerlicherweise, glücklicherweise.','Erfreulicherweise sank die Fehlerquote.'],
['Cấu trúc song song','sowohl … als auch …; weder … noch … với cùng loại từ.','Weder die Kosten noch die Risiken stiegen.'],
['Dấu câu văn phức','Dấu phẩy, gạch ngang, hai chấm trong câu dài.','Eines ist klar: Die Sicherheit geht vor.'],
['Biến đổi câu chủ động–bị động','Giữ nguyên nghĩa khi đổi thể và nhấn mạnh.','Man prüfte die Maschine. → Die Maschine wurde geprüft.'],
['Biến đổi Nominal–Verbal','Nach der Prüfung → Nachdem geprüft wurde …','Vor Arbeitsbeginn ist die Anlage zu prüfen.'],
['Từ vựng học thuật họ từ','analysieren–Analyse–analytisch; Methode–methodisch.','eine methodische Vorgehensweise'],
['Thành ngữ công việc','grünes Licht geben; auf Hochtouren laufen; den Überblick behalten.','Die Produktion läuft auf Hochtouren.'],
['Giảm nhẹ phê bình','Nicht ganz optimal; Es gäbe noch Verbesserungspotenzial.','Hier gäbe es noch Verbesserungspotenzial.'],
['Thuyết trình C1','Einleitend …; Im Folgenden werde ich …; Abschließend …','Im Folgenden gehe ich auf drei Punkte ein.'],
['Phản biện lịch sự','Ich verstehe Ihren Punkt, allerdings …','Dem möchte ich entgegenhalten, dass …'],
['Tóm tắt và tổng hợp','Während A betont …, hebt B hervor …','Beide Autoren sind sich einig, dass …'],
['Mô tả xu hướng phức tạp','stagnieren, sich verdoppeln, einen Höhepunkt erreichen.','Die Nachfrage erreichte einen Höhepunkt.'],
['Điều kiện và hệ quả pháp lý','im Falle von; unter der Voraussetzung, dass …','Im Falle einer Störung ist die Anlage abzuschalten.'],
['Ngôn ngữ hợp đồng','Der Auftragnehmer verpflichtet sich, …; Die Haftung ist ausgeschlossen.','Die Parteien vereinbaren Folgendes:'],
['Ngôn ngữ báo chí','überschattet von; im Zuge von; angesichts der Lage.','Angesichts der Lage wurden Maßnahmen ergriffen.'],
['Sắc thái động từ nói','behaupten, einräumen, betonen, andeuten, warnen.','Er räumte ein, einen Fehler gemacht zu haben.'],
['Câu chen giải thích','…, das heißt, …; …, beziehungsweise …','Die Anlage, das heißt die Laseranlage, wird gewartet.'],
['Nhấn mạnh bằng erst/schon/allein','Erst gestern; schon der Gedanke; allein die Kosten.','Allein die Wartung kostet Tausende.'],
['Phân biệt nämlich/nämlich là','nämlich đứng sau động từ, giải thích lý do.','Er kommt nicht, er ist nämlich krank.'],
['Động từ vị trí cuối nhiều động từ','…, dass er die Maschine hat prüfen lassen müssen.','Ich weiß, dass er kommen wird.'],
['Tương lai hoàn thành Futur II','wird … gemacht haben: dự đoán về quá khứ.','Er wird den Fehler schon bemerkt haben.'],
['Câu ước và tiếc nuối','Hätte ich doch …! Wäre ich nur …!','Wäre ich nur früher gekommen!'],
['Register email C1','Bezugnehmend auf unser Gespräch …; In Erwartung Ihrer Antwort.','Für weitere Fragen stehe ich jederzeit zur Verfügung.'],
['Biên tập: thừa và mơ hồ','Cắt Wiederholung, làm rõ đại từ mơ hồ.','Der Bericht wurde von ihm erstellt und von ihm geprüft.'],
['Chơi chữ và ẩn dụ nhận diện','Brücken bauen, Eis brechen, ins kalte Wasser springen.','Er musste ins kalte Wasser springen.'],
],
C2: [
['Chọn cấu trúc theo ý định','Cùng một nội dung, đổi cấu trúc để đổi trọng tâm và sắc thái.','Nicht die Kosten, sondern die Sicherheit steht im Vordergrund.'],
['Cụm danh từ cực phức','Thuộc tính mở rộng nhiều lớp trong văn hành chính/học thuật.','die von der Geschäftsleitung im vergangenen Jahr beschlossenen Maßnahmen'],
['Câu chen và tỉnh lược văn học','Gạch ngang, ngoặc, tỉnh lược có chủ ý tạo nhịp.','Er kam — spät, wie immer — und schwieg.'],
['Song song và nhịp câu','Parallelismus ba vế trong diễn thuyết.','Wir prüfen, wir dokumentieren, wir verbessern.'],
['Konjunktiv văn học/báo chí','Konjunktiv I duy trì khoảng cách tường thuật.','Er sei, so heißt es, längst abgereist.'],
['Konjunktiv châm biếm','Ước/điều kiện dùng để mỉa mai.','Das wäre ja noch schöner!'],
['Giả định nhiều lớp','Điều kiện lồng điều kiện, quá khứ–hiện tại–tương lai.','Hätte man früher gehandelt, wäre die Lage heute eine andere.'],
['Thành ngữ và tục ngữ','Wer A sagt, muss auch B sagen; Übung macht den Meister.','Aller Anfang ist schwer.'],
['Chơi chữ và đồng âm','Wortspiel dựa trên nghĩa đôi: Bank (ghế/ngân hàng).','Er sitzt auf der Bank und denkt an die Bank.'],
['Ẩn dụ và hoán dụ','das Herz der Stadt; die Krone entschied.','Die Fabrik ist das Herz der Region.'],
['Uyển ngữ và nói giảm','entschlafen thay sterben; freisetzen thay entlassen.','Er ist friedlich entschlafen.'],
['Hàm ý văn hóa','Tham chiếu lịch sử/văn học trong báo chí Đức.','Das ist ein Pyrrhussieg.'],
['Đổi register tức thì','Cùng thông điệp: khẩu ngữ, trung tính, trang trọng, hành chính.','Komm her! / Kommen Sie bitte her. / Es wird gebeten, sich einzufinden.'],
['Biên tập mơ hồ','Phát hiện đại từ/cấu trúc gây hiểu hai nghĩa.','Er sagte dem Kollegen, dass er ihn morgen anrufen werde.'],
['Biên tập thừa và sai collocation','eine Entscheidung fällen (không *machen trong văn trang trọng).','einen Beschluss fassen'],
['Trọng tâm và tiêu điểm','Vị trí cuối câu mang thông tin mới nhất.','Geprüft wurde die Maschine erst gestern.'],
['Sắc thái modalpartikeln sâu','ja/doch/eben/halt/schon/wohl/denn theo ngữ cảnh.','Was ist denn hier los?'],
['Phương ngữ nhận diện','moin, Servus, Grüß Gott; vùng và mức trang trọng.','Servus! Wie geht es dir?'],
['Khẩu ngữ và rút gọn','hab ich, gehts, n bisschen trong hội thoại tự nhiên.','Haste mal kurz Zeit?'],
['Văn phong khoa học','Khách quan hóa: Es zeigt sich, dass …; Die Ergebnisse legen nahe …','Die Ergebnisse legen nahe, dass der Effekt stabil ist.'],
['Văn phong pháp lý','soweit, sofern, unbeschadet, vorbehaltlich.','Sofern nichts anderes vereinbart ist, gilt …'],
['Văn phong báo chí bình luận','Câu ngắn, câu hỏi tu từ, ẩn dụ chính trị.','Die Frage ist nur: zu welchem Preis?'],
['Diễn thuyết: mở đầu và kết','Anrede, These, Appell; kết bằng hình ảnh.','Meine Damen und Herren, die Zeit drängt.'],
['Tranh biện đối kháng','Phản biện trực tiếp mà vẫn giữ lịch sự.','Ihr Argument greift zu kurz, weil …'],
['Tóm tắt đa nguồn','Tổng hợp lập trường trái ngược không thiên vị.','Während die einen warnen, verweisen andere auf Chancen.'],
['Dịch ý và mediation','Truyền đạt ý, giữ sắc thái, không dịch từng chữ.','Das ist nicht mein Bier. → Das geht mich nichts an.'],
['Hài hước và mỉa mai','Ironie nhận diện qua ngữ cảnh và cường điệu.','Na, das hat ja toll geklappt!'],
['Câu dài văn học','Nhịp, dấu phẩy, mệnh đề lồng trong văn xuôi.','Als er, müde von der langen Reise, endlich ankam, war es bereits dunkel.'],
['Thơ và nhịp điệu','Reim, Metrum, Bildsprache cơ bản.','Über allen Gipfeln ist Ruh.'],
['Từ cổ và văn ngôn còn sống','obgleich, wenngleich, indessen, mithin.','Mithin bleibt festzuhalten, dass …'],
['Cấu tạo từ sáng tạo','Ghép từ mới có nghĩa trong báo chí: Klimawandelfolgen.','die Fachkräftemangeldebatte'],
['Hậu tố sắc thái','-chen giảm nhẹ, -erei tiêu cực, -tum tập thể.','die Bürokratie, das Unternehmertum'],
['Động từ tiền tố hiếm','obliegen, anheimfallen, sich entziehen.','Die Entscheidung obliegt der Leitung.'],
['Genitiv văn chương','eines Tages, des Nachts, guter Dinge sein.','Eines Tages wird sich das ändern.'],
['Dativ tự do','mir ist kalt; dem Kind ist langweilig (cảm giác).','Mir ist heute nicht gut.'],
['Akkusativ thời gian','jeden Tag, den ganzen Sommer, nächste Woche.','Den ganzen Tag hat es geregnet.'],
['Câu không động từ','Tiêu đề, khẩu hiệu, ghi chú: Sicherheit zuerst!','Qualität vor Quantität.'],
['Đảo ngữ văn chương','Kam er doch zu spät …; Und siehe da …','Und siehe da, es funktionierte.'],
['Tường thuật tự do gián tiếp','Erlebte Rede trong văn học.','Morgen würde er abreisen. Endlich!'],
['Sắc thái thì quá khứ','Präteritum kể, Perfekt khẩu ngữ, Plusquamperfekt lùi mốc.','Er war gegangen, bevor ich kam.'],
['Tương lai và dự đoán chắc chắn','Futur I/II + wohl/vermutlich/sicherlich.','Er wird es wohl vergessen haben.'],
['Câu điều kiện tu từ','Wenn das keine Überraschung ist!','Wenn ich das gewusst hätte!'],
['Nhượng bộ cực đoan','Mag er auch recht haben, so bleibt doch …','Mag die Kritik berechtigt sein, sie ändert nichts.'],
['So sánh thành ngữ sâu','wie ein Blitz aus heiterem Himmel.','Die Nachricht kam wie ein Blitz aus heiterem Himmel.'],
['Phủ định sắc thái','keineswegs, keineswegs aber, mitnichten.','Das ist keineswegs selbstverständlich.'],
['Khẳng định sắc thái','durchaus, allerdings, freilich, gewiss.','Das ist durchaus möglich.'],
['Liên từ hiếm','zumal, insofern, insoweit, dergestalt.','Zumal die Zeit drängt, müssen wir handeln.'],
['Cụm cố định trang trọng','in Anbetracht, im Hinblick auf, mit Rücksicht auf.','Im Hinblick auf die Kosten ist Vorsicht geboten.'],
['Biên tập phong cách','Đổi động từ yếu, cắt danh từ hóa thừa, giữ nhịp.','Die Durchführung der Prüfung erfolgt → Wir prüfen.'],
['Kiểm chứng collocation','starke/schwache Verben đi với danh từ trừu tượng.','einen Verdacht hegen, Kritik üben'],
['Ngôn ngữ chuyên ngành sâu','Thuật ngữ laser/bếp/khách sạn/bán hàng ở mức chuyên gia.','Die Schnittparameter werden materialabhängig angepasst.'],
['Đàm phán cấp cao','Drohung lịch sự, nhượng bộ có điều kiện, giữ thể diện.','Wir wären bereit, entgegenzukommen, sofern …'],
['Khủng hoảng và truyền thông','Erklärung, Bedauern, Maßnahmen, Ausblick.','Wir bedauern den Vorfall und haben Maßnahmen ergriffen.'],
['Hồi ký và kể dài','Rückblick, Wendepunkt, Reflexion.','Im Rückblick war es die richtige Entscheidung.'],
],
};

// ---------- extraction helpers ----------
function extractLiteral(src, marker) {
  const i = src.indexOf(marker); if (i < 0) return null;
  let j = i + marker.length;
  while (j < src.length && !'[{'.includes(src[j])) j++;
  let d = 0, inS = null, esc = false;
  for (let k = j; k < src.length; k++) {
    const c = src[k];
    if (inS) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === inS) inS = null; }
    else if (c === '"' || c === "'" || c === '`') inS = c;
    else if (c === '[' || c === '{') d++;
    else if (c === ']' || c === '}') { d--; if (!d) return src.slice(j, k + 1); }
  }
  return null;
}
const evalLit = (src, marker) => { const lit = extractLiteral(src, marker); return lit ? vm.runInNewContext('(' + lit + ')') : null; };
const evalFile = (p, ret) => vm.runInNewContext(read(p).replace(/^export /gm, '') + ';' + ret, { console });
const stripTags = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const norm = (s) => String(s || '').toLowerCase().replace(/^(der|die|das|den|dem|des)\s+/, '').replace(/[„“"']/g, '').replace(/\s+/g, ' ').trim();
const PROF = /(laser|küche|koch|hotel|zimmerreinigung|housekeeping|verkauf|kunde|sicherheit|vertrag|maschine|werkstatt|schicht|gast|restaurant|reinigung|wartung|qualität|produktion|bếp|buồng phòng|bán hàng|an toàn|hợp đồng|khách sạn)/i;

// topic skeletons
const topics = [];
for (const level of LEVELS) TOPICS[level].forEach(([titleVi, titleDe, kw], i) => {
  topics.push({ id: `de-${level.toLowerCase()}-${String(i + 1).padStart(2, '0')}`, level, order: topics.length + 1,
    titleVi, titleDe, kw: kw.split(' '), vocab: [], coreSentences: [], dialogues: [], reading: [], videos: [] });
});
const byLevel = Object.fromEntries(LEVELS.map(l => [l, topics.filter(t => t.level === l)]));
function assign(levels, text) {
  const hay = ' ' + String(text || '').toLowerCase() + ' ';
  let best = null, bestScore = 0;
  for (const l of levels) for (const t of byLevel[l]) {
    let s = 0; for (const k of t.kw) if (k.length > 2 && hay.includes(k)) s++;
    if (s > bestScore) { bestScore = s; best = t; }
  }
  if (best) return best;
  // fallback: least-filled topic of first allowed level
  return byLevel[levels[0]].slice().sort((a, b) => a.vocab.length + a.coreSentences.length - (b.vocab.length + b.coreSentences.length))[0];
}

// ---------- vocab pool ----------
const vocabPool = new Map(); // norm term -> entry
function addVocab(e) {
  if (!e.term) return;
  const key = norm(e.term); if (!key || key.length < 2) return;
  const old = vocabPool.get(key);
  if (!old) { vocabPool.set(key, { article: null, plural: null, vi: null, en: null, zh: null, pinyin: null, colloc: null, example: null, professional: false, ...e, term: e.term.trim() }); return; }
  for (const f of ['article','plural','vi','en','zh','pinyin','colloc','example']) if (!old[f] && e[f]) old[f] = e[f];
  old.professional = old.professional || e.professional;
  if (!old.sources.includes(e.sources[0])) old.sources.push(e.sources[0]);
}
const parseArticle = (term) => { const m = String(term).match(/^(der|die|das)\s+(.+)$/); return m ? { article: m[1], term: m[2] } : { article: null, term }; };

// 1) PolyGlot Path — parallel EN/ZH/pinyin/VI/DE (kw, KW2, KW3)
const poly = read('public/polyglot-path.html');
const polyTopics = evalLit(poly, 'var TOPICS=') || [];
const polyLevel = { 'gioi-thieu-ban-than':'A1','gia-dinh-que-quan':'A1','so-dem-thoi-gian':'A1','thoi-tiet-lich-trinh':'A1','so-thich-cuoi-tuan':'A1','mieu-ta-nguoi-do-vat':'A1','tim-viec-cv':'B1','phong-van':'B1','thuong-luong-luong':'B2','hop-dong-thu-viec':'B1','ngay-dau-di-lam':'A1','gioi-thieu-kinh-nghiem':'B1','nhan-chi-dao':'B1','bao-cao-tien-do':'B1','hoi-lai-khi-chua-ro':'A2','bao-loi-su-co':'B1','an-toan-lao-dong':'B1','ca-lam-doi-ca':'A2','xin-nghi-phep':'A2','hop-thao-luan':'B2' };
function addPolyKw(rows, topicId) {
  for (const r of rows || []) { if (!Array.isArray(r) || r.length < 5) continue;
    const [vi, en, zh, pinyin, de] = r; const p = parseArticle(de);
    addVocab({ term: p.term, article: p.article, vi, en, zh, pinyin, levelHint: polyLevel[topicId] || 'A2',
      matchText: `${vi} ${de} ${topicId}`, sources: ['polyglot-path'], professional: PROF.test(de + vi) });
  }
}
for (const t of polyTopics) addPolyKw(t.kw, t.id);
for (const name of ['KW2', 'KW3']) { const obj = evalLit(poly, `var ${name}=`) || {}; for (const [id, rows] of Object.entries(obj)) addPolyKw(rows, id); }

// 2) Elio Từ Vựng — 1800 items with article/plural detail, phrase, example
const tuvung = evalLit(read('public/elio-tu-vung.html'), 'const D=') || [];
for (const x of tuvung) {
  const p = parseArticle(x.de);
  const pluralM = String(x.detail || '').match(/die\s+([A-ZÄÖÜ][\wäöüß-]*)/);
  addVocab({ term: p.term, article: p.article, plural: pluralM ? 'die ' + pluralM[1] : (String(x.detail||'').includes('không có số nhiều') ? '—' : null),
    vi: x.vi, colloc: x.phrase || null, example: x.example || null, levelHint: 'B1',
    matchText: `${x.sub} ${x.topic} ${x.vi} ${x.de}`, sources: ['elio-tu-vung:' + (x.source || '')], professional: PROF.test(x.de + x.vi + x.sub) });
}

// 3) telc B1/B2 vocab groups + diagnostic + plus lists
const rich = { B1: evalFile('src/data/telc-b2/data-vocab-rich.js', 'B1_GROUPS'), B2: evalFile('src/data/telc-b2/data-vocab-rich.js', 'B2_TELC_TOPICS'), DIAG: evalFile('src/data/telc-b2/data-vocab-rich.js', 'DIAG_GROUP') };
for (const [lvl, groups] of [['B1', rich.B1], ['B2', rich.B2], ['B2', [rich.DIAG]]])
  for (const g of groups || []) for (const it of g.items || []) {
    const p = parseArticle(it.de);
    addVocab({ term: p.term, article: p.article, vi: it.vi, colloc: it.col || null, example: it.ex || null,
      levelHint: lvl, matchText: `${g.name} ${g.nameVi} ${it.vi} ${it.de}`, sources: ['telc-b2-vocab'], professional: PROF.test(it.de + it.vi) });
  }
const plus = evalFile('src/data/telc-b2/data-vocab-plus.js', '({TOPIC_PLUS,NVV,NOMINALISIERUNG,REDEMITTEL_DISKUSSION,REDEMITTEL_EMAIL,TELC_TYPICAL,SYNONYM_GROUPS})');
for (const rows of Object.values(plus.TOPIC_PLUS || {})) for (const it of rows) { const p = parseArticle(it.de);
  addVocab({ term: p.term, article: p.article, vi: it.vi, example: it.example, levelHint: 'B2', matchText: it.vi + it.de, sources: ['telc-b2-plus'], professional: PROF.test(it.de + it.vi) }); }
for (const [rows, src] of [[plus.NVV,'telc-nvv'],[plus.REDEMITTEL_DISKUSSION,'telc-redemittel'],[plus.REDEMITTEL_EMAIL,'telc-redemittel'],[plus.TELC_TYPICAL,'telc-typical']])
  for (const it of rows || []) { const p = parseArticle(it.de);
    addVocab({ term: p.term, article: p.article, vi: it.vi, example: it.example, levelHint: 'B2', matchText: it.vi + it.de, sources: [src], professional: PROF.test(it.de + it.vi) }); }
for (const it of plus.NOMINALISIERUNG || []) { const p = parseArticle(it.nominal || '');
  addVocab({ term: p.term, article: p.article, vi: it.phrase, example: it.example, levelHint: 'B2', matchText: it.phrase, sources: ['telc-nominalisierung'], professional: false }); }

// 4) Specialties (professional branches)
const specialties = evalFile('src/data/specialties.js', 'SPECIALTIES');
for (const br of specialties) for (const w of br.words) {
  addVocab({ term: w.german, article: w.article || null, vi: w.vietnamese, example: w.example_de || null,
    levelHint: w.level && LEVELS.includes(w.level) ? w.level : 'B1', matchText: `${br.de} ${br.vi} ${w.vietnamese} ${w.german}`,
    sources: ['specialties:' + br.id], professional: true, branch: br.id });
}

// 5) Situations game vocab + 6) de.js sample lesson vocab
const sitTopics = [];
for (const f of ['a','b','c']) sitTopics.push(...evalFile(`src/data/situations-game-${f}.js`, `SITUATION_TOPICS_${f.toUpperCase()}`));
for (const t of sitTopics) for (const pat of t.patterns) for (const [de, vi] of pat.vocab || []) {
  const p = parseArticle(de);
  addVocab({ term: p.term, article: p.article, vi, levelHint: 'B1', matchText: `${t.title} ${vi} ${de}`, sources: ['situations-game'], professional: PROF.test(de + vi) });
}
const deLesson = evalLit(read('public/daniel-polyglot/data/de.js'), 'lessonDE =');
for (const v of deLesson?.vocab || []) { const p = parseArticle(v[0]);
  addVocab({ term: p.term, article: p.article, plural: v[1] && v[1] !== '—' ? v[1] : null, vi: v[3], colloc: v[4], example: v[5],
    levelHint: 'B1', matchText: 'máy móc ngày làm ' + v[0] + v[3], sources: ['daniel-polyglot-de-sample'], professional: true }); }

// 7) Elio Nói key-vocab tables (47 telc Teil-2 lessons)
const noi = read('public/elio-noi.html');
const noiCards = noi.split(/<details class="card"/).slice(1);
const noiLessons = [];
for (const card of noiCards) {
  const title = stripTags((card.match(/<summary>([\s\S]*?)<\/summary>/) || [])[1] || '');
  const rows = [...card.matchAll(/<tr><td>([\s\S]*?)<\/td><td>([\s\S]*?)<\/td><\/tr>/g)].map(m => [stripTags(m[1]), stripTags(m[2])]);
  for (const [de, vi] of rows) { const p = parseArticle(de);
    addVocab({ term: p.term, article: p.article, vi, levelHint: 'B1', matchText: `${title} ${vi} ${de}`, sources: ['elio-noi'], professional: PROF.test(de + vi) }); }
  const sents = [...card.matchAll(/<span class="sent"[^>]*>([\s\S]*?)<\/span>\s*<span class="sent-note sent-vi"><strong>Nghĩa:<\/strong>([\s\S]*?)<\/span>/g)]
    .map(m => ({ de: stripTags(m[1]).replace(/^[„"]|[“"]$/g, ''), vi: stripTags(m[2]) })).filter(s => s.de.length > 15);
  const main = stripTags((card.match(/Ý chính:<\/strong>([\s\S]*?)<\/h3>/) || [])[1] || '');
  noiLessons.push({ title, sents, main });
}

// 8) HSK bank Deutsch column: parallel fill + lexical bank
const hskBank = new Map();
for (const f of fs.readdirSync(path.join(ROOT, 'public/daniel-polyglot/data/hsk')).filter(x => x.endsWith('.json') && x !== 'manifest.json')) {
  for (const e of JSON.parse(read('public/daniel-polyglot/data/hsk/' + f))) {
    if (!e.de) continue;
    for (const part of String(e.de).split(/[,;]/).map(s => s.trim()).filter(Boolean)) {
      const p = parseArticle(part); const key = norm(p.term);
      if (!key || key.length < 2 || /[()]/.test(part)) continue;
      if (!hskBank.has(key)) hskBank.set(key, { term: p.term, article: p.article, vi: e.vi, en: e.en, zh: e.hanzi, pinyin: e.pinyin, hskLevel: e.level });
    }
  }
}
for (const [key, v] of vocabPool) { const h = hskBank.get(key); if (h) { v.en = v.en || h.en; v.zh = v.zh || h.zh; v.pinyin = v.pinyin || h.pinyin; } }

// assign harvested vocab to topics (level hint, widened one level up for B1/B2 pools)
const widen = { A1:['A1','A2'], A2:['A2','A1','B1'], B1:['B1','B2','A2'], B2:['B2','B1','C1'], C1:['C1','B2','C2'], C2:['C2','C1'] };
for (const v of vocabPool.values()) {
  const t = assign(widen[v.levelHint] || ['B1'], v.matchText);
  v.level = t.level; v.topicId = t.id; t.vocab.push(v);
}
// fill topics below target from HSK-reverse bank by keyword match (labelled source)
const usedBank = new Set([...vocabPool.values()].map(v => norm(v.term)));
for (const t of topics) {
  const target = TARGET.vocabPerTopic[t.level];
  if (t.vocab.length >= target) continue;
  for (const [key, h] of hskBank) {
    if (t.vocab.length >= target) break;
    if (usedBank.has(key)) continue;
    const hay = `${h.vi} ${h.en} ${h.term}`.toLowerCase();
    if (!t.kw.some(k => k.length > 3 && hay.includes(k))) continue;
    const entry = { term: h.term, article: h.article, plural: null, vi: h.vi, en: h.en, zh: h.zh, pinyin: h.pinyin,
      colloc: null, example: null, levelHint: t.level, level: t.level, topicId: t.id, matchText: hay,
      sources: ['hsk-reverse-bank'], hskLevel: h.hskLevel, professional: PROF.test(h.term + h.vi) };
    usedBank.add(key); vocabPool.set(key, entry); t.vocab.push(entry);
  }
}

// second fill pass: remaining slots from bank by HSK level band (disclosed, topicMatch='level-band')
const bandOrder = { A1:['1','2','3'], A2:['2','3','4'], B1:['3','4','5'], B2:['4','5','6'], C1:['6','7-9','7','8','9'], C2:['7-9','7','8','9','6'] };
for (const t of topics) {
  const target = TARGET.vocabPerTopic[t.level];
  for (const band of bandOrder[t.level]) {
    if (t.vocab.length >= target) break;
    for (const [key, h] of hskBank) {
      if (t.vocab.length >= target) break;
      if (usedBank.has(key) || String(h.hskLevel) !== band) continue;
      const entry = { term: h.term, article: h.article, plural: null, vi: h.vi, en: h.en, zh: h.zh, pinyin: h.pinyin,
        colloc: null, example: null, levelHint: t.level, level: t.level, topicId: t.id, matchText: h.vi,
        sources: ['hsk-reverse-bank'], hskLevel: h.hskLevel, topicMatch: 'level-band', professional: PROF.test(h.term + h.vi) };
      usedBank.add(key); vocabPool.set(key, entry); t.vocab.push(entry);
    }
  }
}

// ---------- core sentences ----------
const coreSeen = new Set();
function addCore(levels, s, matchText) {
  const key = norm(s.de); if (!key || coreSeen.has(key) || s.de.length < 12) return;
  coreSeen.add(key);
  const t = assign(levels, matchText || (s.de + ' ' + (s.vi || '')));
  t.coreSentences.push({ de: s.de, en: s.en || null, zh: s.zh || null, pinyin: s.pinyin || null, vi: s.vi || null, source: s.source });
}
const sent = evalLit(poly, 'var SENT=') || {};
for (const [id, rows] of Object.entries(sent)) for (const r of rows)
  addCore(widen[polyLevel[id] || 'A2'], { vi: r[0], en: r[1], zh: r[2], pinyin: r[3], de: r[4], source: 'polyglot-path' }, id + r[0]);
for (const t of sitTopics) for (const pat of t.patterns) for (const ex of pat.examples || [])
  addCore(['B1','B2'], { de: ex.de, vi: ex.vi, source: 'situations-game' }, t.title + ex.vi);
for (const lesson of noiLessons) for (const s of lesson.sents.slice(0, 14))
  addCore(['B1','B2'], { de: s.de, vi: s.vi, source: 'elio-noi' }, lesson.title + s.vi);
for (const v of vocabPool.values()) if (v.example && v.sources[0] !== 'hsk-reverse-bank')
  addCore(widen[v.level] || ['B1'], { de: v.example, vi: null, source: 'vocab-example:' + v.sources[0] }, v.matchText);
for (const level of LEVELS) GRAMMAR[level].forEach(([title, ruleVi, example], i) => {
  if (!/[.!?]$/.test(example) || example.split(' ').length < 4) return;
  const t = byLevel[level][Math.floor(i / 3)] || byLevel[level][0];
  const key = norm(example); if (coreSeen.has(key)) return; coreSeen.add(key);
  t.coreSentences.push({ de: example, en: null, zh: null, pinyin: null, vi: null, source: 'authored-grammar-example:' + title });
});
for (const t of topics) t.coreSentences.sort((a, b) => (b.en ? 1 : 0) - (a.en ? 1 : 0) || a.de.length - b.de.length);

// ---------- dialogues ----------
const dia = evalLit(poly, 'var DIALOGUES=') || {};
for (const [id, convs] of Object.entries(dia)) for (const c of convs) {
  const turns = (c.turns || []).filter(tr => Array.isArray(tr) && tr.length >= 6)
    .map(tr => ({ speaker: tr[0], vi: tr[1], en: tr[2], zh: tr[3], pinyin: tr[4], de: tr[5] }));
  if (turns.length < 2) continue;
  const t = assign(widen[polyLevel[id] || 'B1'], id + c.t + c.s);
  t.dialogues.push({ title: c.t, situationVi: c.s, roles: c.r, turns, source: 'polyglot-path' });
}
for (const lesson of noiLessons) {
  if (lesson.sents.length < 6) continue;
  const half = Math.ceil(lesson.sents.length / 2);
  const turns = lesson.sents.map((s, i) => ({ speaker: i < half ? 'A' : 'B', de: s.de, vi: s.vi, en: null, zh: null, pinyin: null }));
  const t = assign(['B1','B2'], lesson.title);
  t.dialogues.push({ title: lesson.title, situationVi: lesson.main || null, roles: ['Người thứ nhất', 'Người thứ hai'], turns, source: 'elio-noi-telc-teil2' });
  if (lesson.main) t.reading.push({ title: lesson.title + ' — ý chính', textVi: lesson.main, textDe: lesson.sents.slice(0, 6).map(s => s.de).join(' '), source: 'elio-noi' });
}
for (const t0 of sitTopics) for (const pat of t0.patterns) {
  const d = pat.dialogue; if (!d) continue;
  const turns = (Array.isArray(d) ? d : d.turns || []).map(tr => Array.isArray(tr)
    ? { speaker: tr[0], de: tr[1], vi: tr[2] || null, en: null, zh: null, pinyin: null }
    : { speaker: tr.speaker || tr.role || 'A', de: tr.de || tr.text, vi: tr.vi || null, en: null, zh: null, pinyin: null }).filter(tr => tr.de);
  if (turns.length < 2) continue;
  const t = assign(['B1','B2'], t0.title + pat.vi);
  t.dialogues.push({ title: pat.formula, situationVi: pat.note || pat.vi, roles: ['A', 'B'], turns, source: 'situations-game' });
}

// ---------- reading: telc diagnostic + email/speaking samples + reading imports ----------
const diag = { texts: evalFile('src/data/telc-b2/data-diagnostic.js', 'LESEN1_TEXTS'), lesen2: evalFile('src/data/telc-b2/data-diagnostic.js', 'LESEN2_TEXT'),
  ads: evalFile('src/data/telc-b2/data-diagnostic.js', 'LESEN3_ADS'), hoeren: evalFile('src/data/telc-b2/data-diagnostic.js', 'HOEREN_TEILE') };
for (const x of diag.texts || []) assign(['B2'], x.text).reading.push({ title: x.label || 'telc B2 Lesen', textDe: x.text, textVi: x.explain || null, source: 'telc-b2-diagnostic' });
if (diag.lesen2) assign(['B2','C1'], diag.lesen2).reading.push({ title: 'telc B2 Lesen Teil 2', textDe: diag.lesen2, textVi: null, source: 'telc-b2-diagnostic' });
for (const x of diag.ads || []) assign(['B1','B2'], x.text).reading.push({ title: 'telc Lesen Teil 3 — quảng cáo', textDe: x.text, textVi: null, source: 'telc-b2-diagnostic' });
const content = evalFile('src/data/telc-b2/data-content.js', '({EMAIL_SAMPLES,SPEAKING_SAMPLES,PHRASES_TEIL2,PHRASES_TEIL3,CONNECTORS})');
for (const x of content.EMAIL_SAMPLES || []) assign(['B1','B2'], x.situation + x.body).reading.push({ title: x.title, textDe: x.body, textVi: x.note || x.situation, source: 'telc-email-sample' });
for (const x of content.SPEAKING_SAMPLES || []) assign(['B1','B2'], x.title + x.body).reading.push({ title: x.title, textDe: x.body, textVi: null, source: 'telc-speaking-sample' });
let readingImports = 0;
for (const f of fs.readdirSync(path.join(ROOT, 'public/imports')).filter(x => /^reading-.*\.json$/.test(x) && !x.includes('manifest') && !x.includes('folders'))) {
  let recs; try { recs = JSON.parse(read('public/imports/' + f)); } catch { continue; }
  for (const r of Array.isArray(recs) ? recs : []) {
    const lvl = LEVELS.includes(r.level) ? r.level : 'B1';
    const texts = [];
    (function walk(o) { if (typeof o === 'string') { if (o.length > 120 && /[äöüß]|\b(und|die|der|das|ist|nicht)\b/i.test(o)) texts.push(o); }
      else if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') Object.values(o).forEach(walk); })(r.data || r);
    const uniq = [...new Set(texts)].slice(0, 3);
    if (!uniq.length) continue;
    readingImports++;
    assign([lvl, 'B2'], r.title + uniq[0]).reading.push({ title: r.title, textDe: uniq.join('\n\n'), textVi: null, source: 'reading-imports-telc' });
  }
}

// ---------- grammar: authored spine 3/topic + harvested reference nodes ----------
const grammarHarvest = [];
for (const g of evalFile('src/data/telc-b2/data-grammar.js', 'GRAMMAR_TOPICS_FULL'))
  grammarHarvest.push({ level: 'B2', title: g.name, ruleVi: g.intro, examples: (g.examples || []).map(e => Array.isArray(e) ? e[0] : e.de || e), source: 'telc-b2-grammar' });
for (const g of evalFile('src/data/telc-b2/data-grammar-b1.js', 'B1_TOPICS'))
  grammarHarvest.push({ level: 'B1', title: g.name, ruleVi: g.explain, examples: (g.examples || []).map(e => Array.isArray(e) ? e[0] : e.de || e), source: 'telc-b1-grammar' });
for (const lesson of evalFile('src/data/explore-lessons.js', 'EXPLORE_LESSONS'))
  for (const card of lesson.cards || []) grammarHarvest.push({ level: 'B1', title: `${lesson.title}: ${card.title}`, ruleVi: card.rule, examples: (card.examples || []).map(e => e[0]), source: 'explore-lessons' });
const polyGrammar = evalLit(poly, 'var GRAMMAR=') || [];
for (const g of polyGrammar) if (g.f?.de) grammarHarvest.push({ level: g.lv || 'A1', title: g.t, ruleVi: g.why, examples: g.f.de.slice(0, 4), source: 'polyglot-path-grammar' });

// ---------- videos by lessonKey ----------
const videoCounts = {};
for (const level of LEVELS) {
  const data = JSON.parse(read(`public/daniel-polyglot/data/videos/de-${level.toLowerCase()}.json`));
  videoCounts[level] = data.videos.length;
  const extra = [];
  for (const v of data.videos) {
    const t = topics.find(x => x.id === v.lessonKey);
    if (t && t.videos.length < 2) t.videos.push({ id: v.id, url: v.url, title: v.title, channel: v.channel, topic: v.topic });
    else extra.push(v);
  }
  for (const v of extra) { const t = byLevel[level].slice().sort((a, b) => a.videos.length - b.videos.length)[0];
    if (t.videos.length < 2) t.videos.push({ id: v.id, url: v.url, title: v.title, channel: v.channel, topic: v.topic }); }
}

// ---------- per-topic assembly ----------
const LEVEL_OUTCOME = {
  A1: 'Nghe chỉ dẫn rất ngắn chậm rõ; đọc biển báo/thực đơn/lịch/tin nhắn/biểu mẫu; nói giới thiệu 6–8 câu, mua hàng/gọi món/hỏi đường; viết biểu mẫu/tin nhắn 30–50 từ.',
  A2: 'Nghe thông báo/hẹn/mua hàng/nhà hàng/câu chuyện quá khứ; đọc email/quảng cáo/lịch trình/hướng dẫn; nói kể quá khứ 1–2 phút, đặt hẹn, giải thích vấn đề; viết email 60–90 từ.',
  B1: 'Nghe ý chính/chi tiết thông báo/phỏng vấn/hội thoại công việc; đọc email/báo ngắn/quảng cáo việc/hướng dẫn/hợp đồng đơn giản; nói trình bày 2–3 phút, nêu ý kiến, trả lời phỏng vấn biến thể; viết email 120–180 từ.',
  B2: 'Nghe phỏng vấn/thảo luận/bản tin/hướng dẫn gần tự nhiên; đọc báo/báo cáo/quy định/hợp đồng; nói thuyết trình 4–6 phút, tranh luận/thương lượng/giải thích quy trình; viết ý kiến/báo cáo/tóm tắt 200–300 từ.',
  C1: 'Nghe giảng/thảo luận/phỏng vấn sâu/hàm ý; đọc phân tích dài/hành chính/chuyên ngành; nói 8–10 phút, phản biện, đổi register; viết luận/báo cáo/tóm tắt 350–500 từ.',
  C2: 'Nghe gần như mọi nói chuẩn và nhiều khẩu ngữ/hàm ý/mỉa mai; đọc học thuật/báo chí/hành chính/văn học phức tạp; nói tranh luận dài/thuyết phục; viết bình luận/phê bình/báo cáo có phong cách.',
};
const WRITE_WORDS = { A1: '30–50', A2: '60–90', B1: '120–180', B2: '200–300', C1: '350–500', C2: '700–1.200' };
function exercisesFor(t) {
  const out = []; const vs = t.vocab.filter(v => v.vi);
  const pick = (arr, i, n) => { const r = []; for (let k = 1; r.length < n && k < arr.length; k++) r.push(arr[(i + k * 7) % arr.length]); return r; };
  vs.forEach((v, i) => { if (out.length >= 40) return;
    const ds = pick(vs, i, 3).map(x => x.vi); if (ds.length === 3)
      out.push({ type: 'meaning-mcq', q: `„${v.article ? v.article + ' ' : ''}${v.term}“ nghĩa là gì?`, options: [v.vi, ...ds], answer: 0, explain: v.example || v.colloc || v.vi, source: 'generated-from-vocab' }); });
  t.vocab.filter(v => v.article).forEach((v) => { if (out.length >= 40) return;
    out.push({ type: 'article-mcq', q: `Giống của „${v.term}“ là?`, options: ['der', 'die', 'das'], answer: ['der','die','das'].indexOf(v.article),
      explain: `${v.article} ${v.term}${v.plural ? ', ' + v.plural : ''} — ${v.vi || ''}`, source: 'generated-from-vocab' }); });
  t.vocab.filter(v => v.example && v.example.toLowerCase().includes(norm(v.term).split(' ')[0])).forEach((v) => { if (out.length >= 40) return;
    const word = norm(v.term).split(' ')[0];
    out.push({ type: 'cloze', q: v.example.replace(new RegExp(word, 'i'), '___'), answer: word, explain: `${v.term} — ${v.vi || ''}`, source: 'generated-from-example' }); });
  t.coreSentences.filter(s => s.vi).forEach((s, i) => { if (out.length >= 40) return;
    const ds = pick(t.coreSentences.filter(x => x.vi), i, 3).map(x => x.vi); if (ds.length === 3)
      out.push({ type: 'sentence-meaning-mcq', q: `„${s.de}“ nghĩa là gì?`, options: [s.vi, ...ds], answer: 0, explain: s.vi, source: 'generated-from-core' }); });
  return out.slice(0, 40);
}
const outTopics = topics.map((t, idx) => {
  const gStart = byLevel[t.level].indexOf(t) * 3;
  const grammar = GRAMMAR[t.level].slice(gStart, gStart + 3).map(([title, ruleVi, example], i) => ({
    id: `de-${t.level.toLowerCase()}-g${String(gStart + i + 1).padStart(2, '0')}`, title, ruleVi, examples: [example], source: 'authored-spine' }));
  const shadowLines = [...t.coreSentences.map(s => s.de), ...t.dialogues.flatMap(d => d.turns.map(x => x.de))].slice(0, 5);
  return {
    id: t.id, level: t.level, order: t.order, titleVi: t.titleVi, titleDe: t.titleDe,
    outcomes: [`Chủ đề: ${t.titleVi}.`, LEVEL_OUTCOME[t.level],
      `Gọi chủ động tối thiểu ${Math.round(TARGET.vocabPerTopic[t.level] * 0.6)} đơn vị của chủ đề và dùng ${TARGET.corePerTopic[t.level]} câu lõi trong roleplay không nhìn bài.`],
    vocab: t.vocab.map(v => ({ term: v.term, article: v.article, plural: v.plural, vi: v.vi, en: v.en, zh: v.zh, pinyin: v.pinyin,
      colloc: v.colloc, example: v.example, professional: !!v.professional, sources: v.sources, ...(v.hskLevel ? { hskLevel: v.hskLevel } : {}), ...(v.topicMatch ? { topicMatch: v.topicMatch } : {}), ...(v.branch ? { branch: v.branch } : {}) })),
    coreSentences: t.coreSentences,
    grammar,
    dialogues: t.dialogues,
    reading: t.reading,
    listening: t.videos.map(v => ({ videoId: v.id, url: v.url, title: v.title, channel: v.channel,
      taskVi: `Nghe 2 lượt: lượt 1 không phụ đề ghi ý chính của „${t.titleVi}“, lượt 2 bật phụ đề Đức, chép 5 cụm dùng lại được.` })),
    roleplay: [1, 2, 3].map(n => ({ scenarioVi: `Tình huống ${n} — ${t.titleVi}: đóng vai hai người, dùng ít nhất 8 từ và 3 câu lõi của chủ đề, có một câu hỏi bất ngờ và một lần xin nhắc lại/xác nhận.`,
      starterDe: t.coreSentences[n - 1]?.de || t.dialogues[0]?.turns[0]?.de || null, source: 'authored-task' })),
    shadowing: shadowLines.map((line, i) => ({ line, taskVi: `Nghe–nhại câu ${i + 1} của chủ đề 3 lần: chậm, đúng nhịp, tốc độ tự nhiên; ghi âm và so trọng âm.`, source: 'derived-from-core-dialogue' })),
    writing: [1, 2].map(n => ({ promptVi: n === 1
        ? `Viết ${WRITE_WORDS[t.level]} từ về „${t.titleVi}“ dùng ít nhất 10 từ của chủ đề và 1 cấu trúc ngữ pháp của bài.`
        : `Viết lại nội dung trên ở register khác (thân mật ↔ trang trọng) và tự sửa 3 lỗi cách/đuôi tính từ/trật tự động từ.`,
      starterDe: t.coreSentences[0]?.de || null, source: 'authored-task' })),
    exercises: exercisesFor(t),
    srs: { deckSize: t.vocab.length, newPerDay: t.level <= 'B1' ? 15 : 20, reviewIntervalsDays: [1, 3, 7, 14, 30, 60],
      spiralFrom: topics.slice(Math.max(0, idx - 2), idx).map(x => x.id),
      gateVi: 'Qua chủ đề khi nhớ ≥85% thẻ sau 7 ngày và nói roleplay không nhìn bài.' },
    videos: t.videos,
  };
});

// ---------- counts, manifest, write ----------
const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
const allVocab = outTopics.flatMap(t => t.vocab);
const uniqVocab = new Set(allVocab.map(v => norm(v.term)));
const profUniq = new Set(allVocab.filter(v => v.professional).map(v => norm(v.term)));
const PROF_TOPIC = /(laser|bếp|buồng phòng|bán hàng|an toàn|hợp đồng|máy móc|khách sạn|chuyên ngành|vận hành|sản xuất|chất lượng)/i;
const profTopicUniq = new Set(outTopics.filter(t => PROF_TOPIC.test(t.titleVi)).flatMap(t => t.vocab.map(v => norm(v.term))));
const bySource = {};
for (const v of allVocab) bySource[v.sources[0].split(':')[0]] = (bySource[v.sources[0].split(':')[0]] || 0) + 1;
const perLevel = {};
for (const level of LEVELS) {
  const ts = outTopics.filter(t => t.level === level);
  const vs = ts.flatMap(t => t.vocab);
  perLevel[level] = {
    topics: ts.length, topicsTarget: TARGET.topics[level],
    vocabSlots: vs.length, vocabUniqueInLevel: new Set(vs.map(v => norm(v.term))).size,
    vocabTargetSlots: TARGET.topics[level] * TARGET.vocabPerTopic[level],
    coreSentences: sum(ts, t => t.coreSentences.length), coreTarget: TARGET.topics[level] * TARGET.corePerTopic[level],
    coreWithParallel: sum(ts, t => t.coreSentences.filter(s => s.en && s.zh && s.pinyin && s.vi).length),
    dialogues: sum(ts, t => t.dialogues.length), dialoguesTarget: TARGET.topics[level] * 2,
    readings: sum(ts, t => t.reading.length), readingsTarget: TARGET.topics[level] * 2,
    grammarNodes: sum(ts, t => t.grammar.length),
    exercises: sum(ts, t => t.exercises.length), exercisesTarget: TARGET.topics[level] * 40,
    shadowing: sum(ts, t => t.shadowing.length), roleplay: sum(ts, t => t.roleplay.length),
    writing: sum(ts, t => t.writing.length), videosLinked: sum(ts, t => t.videos.length), videosInLibrary: videoCounts[level],
    vocabWithArticlePlural: vs.filter(v => v.article && v.plural).length,
    vocabWithParallel: vs.filter(v => v.en && v.zh && v.pinyin && v.vi).length,
  };
}
const totals = {
  topics: outTopics.length,
  lexicalUnique: uniqVocab.size, lexicalUniqueExcludingHskReverse: new Set(allVocab.filter(v=>v.sources[0]!=='hsk-reverse-bank').map(v=>norm(v.term))).size, lexicalTarget: TARGET.lexicalUnique, lexicalMissing: Math.max(0, TARGET.lexicalUnique - uniqVocab.size),
  professionalUnique: profUniq.size, professionalInProfessionalTopics: profTopicUniq.size, professionalTarget: TARGET.professionalUnique, professionalMissing: Math.max(0, TARGET.professionalUnique - profUniq.size),
  coreSentences: sum(outTopics, t => t.coreSentences.length), coreTarget: TARGET.coreSentences,
  coreWithParallel: sum(outTopics, t => t.coreSentences.filter(s => s.en && s.zh && s.pinyin && s.vi).length),
  dialogues: sum(outTopics, t => t.dialogues.length), dialoguesTarget: TARGET.dialogues,
  readings: sum(outTopics, t => t.reading.length), readingsTarget: TARGET.readings,
  grammarNodesAuthored: sum(outTopics, t => t.grammar.length), grammarTarget: TARGET.grammarNodes, grammarSlotsTarget: TARGET.grammarSlots,
  grammarHarvestedReference: grammarHarvest.length,
  shadowing: sum(outTopics, t => t.shadowing.length), shadowingTarget: TARGET.shadowing,
  roleplay: sum(outTopics, t => t.roleplay.length), roleplayTarget: TARGET.roleplay,
  writing: sum(outTopics, t => t.writing.length), writingTarget: TARGET.writing,
  exercises: sum(outTopics, t => t.exercises.length), exercisesTarget: TARGET.exercises,
  vocabBySource: bySource,
  hskReverseBankUniqueDe: hskBank.size, hskReverseUnusedInBankFile: hskBank.size - usedBank.size,
  readingImportRecordsUsed: readingImports,
};
const manifest = {
  lang: 'de', version: 'phase2-1', generatedBy: 'scripts/daniel-polyglot/build-de.mjs',
  schema: 'topic {id,level,order,titleVi,titleDe,outcomes,vocab[{term,article,plural,vi,en,zh,pinyin,colloc,example,professional,sources}],coreSentences[{de,en,zh,pinyin,vi,source}],grammar[{id,title,ruleVi,examples,source}],dialogues,reading,listening,roleplay,shadowing,writing,exercises,srs,videos}',
  loadOrder: ['manifest.json', 'curriculum-map.json', 'a1.json', 'a2.json', 'b1.json', 'b2.json', 'c1.json', 'c2.json', 'grammar-reference.json', 'lexical-bank.json'],
  files: Object.fromEntries(LEVELS.map(l => [l, `${l.toLowerCase()}.json`])),
  targets: TARGET, totals, perLevel,
  notes: [
    'Counts are unique emitted items; duplicates removed by normalized term/sentence.',
    'hsk-reverse-bank entries are dictionary equivalents from the HSK bank Deutsch column: parallel EN/ZH/pinyin/VI present, article only when in source, plural/example/colloc missing, CEFR level = assigned topic level (not independently level-verified).',
    'coreSentences en/zh/pinyin are null unless the source had parallel text (polyglot-path); not machine-invented.',
    'B1 grammar order: Konjunktiv II block before Passiv block.',
    'Exercises are generated deterministically from topic vocab/examples/core sentences; writing/roleplay are authored tasks; shadowing lines derive from core sentences/dialogues.',
  ],
};
const curriculumMap = { lang: 'de', levels: LEVELS.map(level => ({ level, outcome: LEVEL_OUTCOME[level],
  topics: outTopics.filter(t => t.level === level).map(t => ({ id: t.id, order: t.order, titleVi: t.titleVi, titleDe: t.titleDe,
    outcomes: t.outcomes, counts: { vocab: t.vocab.length, coreSentences: t.coreSentences.length, dialogues: t.dialogues.length,
      reading: t.reading.length, grammar: t.grammar.length, exercises: t.exercises.length, videos: t.videos.length },
    videoIds: t.videos.map(v => v.id), readingTitles: t.reading.map(r => r.title) })) })) };
fs.mkdirSync(OUT, { recursive: true });
const writeJson = (name, data) => fs.writeFileSync(path.join(OUT, name), JSON.stringify(data));
writeJson('manifest.json', manifest);
writeJson('curriculum-map.json', curriculumMap);
for (const level of LEVELS) writeJson(`${level.toLowerCase()}.json`, { lang: 'de', level, topics: outTopics.filter(t => t.level === level) });
writeJson('grammar-reference.json', { lang: 'de', nodes: grammarHarvest });
writeJson('lexical-bank.json', { lang: 'de', source: 'hsk-reverse-bank-unused',
  entries: [...hskBank.entries()].filter(([k]) => !usedBank.has(k)).map(([, h]) => ({ term: h.term, article: h.article, plural: null, vi: h.vi, en: h.en, zh: h.zh, pinyin: h.pinyin, hskLevel: h.hskLevel })) });
console.log(JSON.stringify({ totals, perLevel }, null, 1));
