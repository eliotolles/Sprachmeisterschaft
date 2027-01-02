// Daniel PolyGlot — 中文 curriculum builder (phase 2).
// Sources (read-only): public/daniel-polyglot/data/hsk/*.json (10,898 entries supplied by Elio)
// and public/daniel-polyglot/data/videos/zh-hsk*.json (194 graded topic slots).
// Output: public/daniel-polyglot/data/curriculum/zh/{manifest,curriculum-map,hsk1..hsk9}.json
// Every item carries 汉字 + pinyin + TTS text + Vietnamese meaning. No standalone pinyin lesson.
// Sentences/dialogues/exercises are generated deterministically from the real HSK vocab
// assigned to each topic (unique zh strings, pinyin concatenated from source pinyin,
// meanings taken from the source vi/en/de glosses). Grammar lessons rotate a curated
// pool per band and are applied to the topic's own vocab.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = join(ROOT, 'public', 'daniel-polyglot', 'data');
const OUT = join(DATA, 'curriculum', 'zh');
mkdirSync(OUT, { recursive: true });

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const TOPIC_COUNT = { 1: 10, 2: 10, 3: 14, 4: 20, 5: 24, 6: 28, 7: 28, 8: 28, 9: 32 };

// ---------- topics from the graded video library (1 slot = 1 curriculum topic) ----------
function loadTopics() {
  const topics = [];
  for (const lv of LEVELS) {
    const vids = readJson(join(DATA, 'videos', `zh-hsk${lv}.json`)).videos;
    const byIndex = new Map();
    for (const v of vids) {
      if (!byIndex.has(v.topicIndex)) byIndex.set(v.topicIndex, { topic: v.topic, videos: [] });
      byIndex.get(v.topicIndex).videos.push(v);
    }
    const idx = [...byIndex.keys()].sort((a, b) => a - b);
    if (idx.length !== TOPIC_COUNT[lv]) throw new Error(`HSK${lv}: expected ${TOPIC_COUNT[lv]} topics, got ${idx.length}`);
    for (const i of idx) {
      const { topic, videos } = byIndex.get(i);
      const m = topic.match(/^(.*?) — (.*?) \((.*)\)$/);
      topics.push({
        id: `zh-hsk${lv}-${String(i).padStart(2, '0')}`,
        level: lv, order: i,
        titleVi: m ? m[1] : topic,
        titleZh: m ? m[2] : topic,
        pinyin: m ? m[3] : '',
        videos: videos.map((v) => ({ id: v.id, url: v.url, title: v.title, channel: v.channel, kind: v.kind || 'main' })),
      });
    }
  }
  topics.forEach((t, i) => { t.globalOrder = i + 1; t.difficultyScore = t.level * 100 + t.order; });
  return topics;
}

// ---------- domain keywords for semantic vocab -> topic assignment ----------
// [regex on titleVi, vi keywords, en keywords, zh substrings]
const DOMAINS = [
  [/chào|giới thiệu|phỏng vấn sâu|nhân vật/i, ['chào', 'tên', 'giới thiệu', 'gặp', 'bạn'], ['hello', 'name', 'meet', 'introduce'], ['你好', '名字', '介绍', '认识']],
  [/số|giờ|ngày|thời gian|lịch/i, ['số', 'giờ', 'ngày', 'tháng', 'năm', 'tuần', 'phút', 'thời gian'], ['number', 'hour', 'day', 'month', 'year', 'week', 'time', 'minute'], ['时间', '今天', '明天', '昨天', '星期', '月', '年', '点']],
  [/gia đình/i, ['gia đình', 'bố', 'mẹ', 'con', 'anh', 'chị', 'em', 'vợ', 'chồng', 'ông', 'bà'], ['family', 'father', 'mother', 'child', 'brother', 'sister', 'wife', 'husband'], ['家', '爸爸', '妈妈', '孩子', '哥哥', '姐姐', '弟弟', '妹妹']],
  [/ăn|uống|nhà hàng|tiêu dùng/i, ['ăn', 'uống', 'cơm', 'trà', 'nước', 'món', 'ngon', 'đói', 'khát', 'thực phẩm'], ['eat', 'drink', 'food', 'tea', 'water', 'rice', 'delicious', 'hungry'], ['吃', '喝', '茶', '饭', '菜', '水', '饿', '渴']],
  [/mua|thương mại|kinh doanh|doanh nghiệp|tiêu dùng|thị trường/i, ['mua', 'bán', 'tiền', 'giá', 'cửa hàng', 'thị trường', 'kinh doanh', 'doanh nghiệp', 'thương mại', 'khách hàng'], ['buy', 'sell', 'money', 'price', 'shop', 'market', 'business', 'enterprise', 'trade', 'customer'], ['买', '卖', '钱', '商店', '市场', '公司', '企业', '商业', '贸易', '价格']],
  [/nhà ở|thuê nhà|đô thị|thành phố|nông thôn/i, ['nhà', 'phòng', 'thuê', 'thành phố', 'đường phố', 'nông thôn', 'làng', 'khu'], ['house', 'room', 'rent', 'city', 'street', 'village', 'rural'], ['家', '房间', '城市', '农村', '房子', '住']],
  [/đi lại|phương tiện|hỏi đường|giao thông|logistics|chuỗi cung ứng/i, ['xe', 'đi', 'đường', 'tàu', 'máy bay', 'giao thông', 'vận chuyển', 'gửi'], ['car', 'road', 'train', 'plane', 'traffic', 'transport', 'deliver'], ['车', '路', '飞机', '火车', '交通', '运输', '物流']],
  [/công việc|nghề|lao động|nhân sự|quản trị|quản lý|dự án|đào tạo|sản xuất/i, ['công việc', 'làm việc', 'nghề', 'nhân viên', 'quản lý', 'dự án', 'sản xuất', 'lao động', 'công ty', 'đào tạo'], ['work', 'job', 'employee', 'manage', 'project', 'produce', 'labor', 'company', 'train'], ['工作', '职业', '员工', '管理', '项目', '生产', '劳动', '公司', '培训']],
  [/sức khỏe|khám bệnh|bệnh viện|y tế|y học/i, ['bệnh', 'bác sĩ', 'sức khỏe', 'thuốc', 'đau', 'cơ thể', 'y tế', 'bệnh viện'], ['ill', 'doctor', 'health', 'medicine', 'pain', 'body', 'medical', 'hospital'], ['病', '医生', '健康', '药', '身体', '医院', '医疗']],
  [/điện thoại|internet|công nghệ|dữ liệu|trí tuệ nhân tạo/i, ['điện thoại', 'máy tính', 'internet', 'công nghệ', 'dữ liệu', 'kỹ thuật', 'mạng'], ['phone', 'computer', 'internet', 'technology', 'data', 'technical', 'network'], ['电话', '电脑', '手机', '技术', '数据', '网络', '科技']],
  [/thời tiết|khí hậu|môi trường/i, ['thời tiết', 'mưa', 'nắng', 'gió', 'nóng', 'lạnh', 'môi trường', 'khí hậu', 'thiên nhiên'], ['weather', 'rain', 'wind', 'hot', 'cold', 'environment', 'climate', 'nature'], ['天气', '雨', '风', '环境', '气候', '自然']],
  [/du lịch/i, ['du lịch', 'khách sạn', 'đi chơi', 'phong cảnh', 'vé', 'hành lý'], ['travel', 'hotel', 'tour', 'ticket', 'luggage', 'scenery'], ['旅行', '旅游', '酒店', '票', '风景']],
  [/trường|giáo dục|đại học|học thuật|nghiên cứu|khoa học/i, ['học', 'trường', 'giáo viên', 'học sinh', 'sinh viên', 'giáo dục', 'nghiên cứu', 'khoa học', 'kiến thức'], ['study', 'school', 'teacher', 'student', 'education', 'research', 'science', 'knowledge'], ['学', '学校', '老师', '学生', '教育', '研究', '科学', '大学']],
  [/thể thao/i, ['thể thao', 'bóng', 'chạy', 'bơi', 'thi đấu', 'vận động'], ['sport', 'ball', 'run', 'swim', 'match', 'exercise'], ['运动', '体育', '球', '跑', '比赛']],
  [/cảm xúc|tâm lý/i, ['cảm xúc', 'vui', 'buồn', 'lo', 'sợ', 'thích', 'yêu', 'tâm lý', 'tâm trạng'], ['feel', 'happy', 'sad', 'worry', 'fear', 'like', 'love', 'psycholog', 'mood'], ['心情', '喜欢', '爱', '高兴', '难过', '心理', '感受']],
  [/ngân hàng|tài chính|kinh tế/i, ['ngân hàng', 'tiền', 'tài chính', 'kinh tế', 'đầu tư', 'giá cả', 'thu nhập'], ['bank', 'money', 'finance', 'econom', 'invest', 'income'], ['银行', '钱', '金融', '经济', '投资']],
  [/bưu điện|gửi hàng/i, ['gửi', 'thư', 'bưu điện', 'gói', 'chuyển phát'], ['send', 'letter', 'post', 'package', 'mail'], ['寄', '信', '邮局', '快递']],
  [/an toàn|báo sự cố|khiếu nại|rủi ro|an ninh/i, ['an toàn', 'nguy hiểm', 'sự cố', 'vấn đề', 'rủi ro', 'bảo vệ', 'khiếu nại'], ['safe', 'danger', 'problem', 'risk', 'protect', 'complain'], ['安全', '危险', '问题', '风险', '保护']],
  [/pháp luật|luật/i, ['pháp luật', 'luật', 'quy định', 'hợp đồng', 'tòa án', 'quyền'], ['law', 'legal', 'rule', 'contract', 'court', 'right'], ['法律', '规定', '合同', '法院', '权利']],
  [/văn hóa|nghệ thuật|văn học|di sản|lịch sử|triết|tôn giáo|mỹ học/i, ['văn hóa', 'nghệ thuật', 'văn học', 'lịch sử', 'truyền thống', 'tác phẩm', 'triết'], ['culture', 'art', 'literature', 'history', 'tradition', 'work', 'philosoph'], ['文化', '艺术', '文学', '历史', '传统', '哲学']],
  [/truyền thông|báo chí|dư luận|không gian công cộng/i, ['báo', 'tin tức', 'truyền thông', 'phóng viên', 'dư luận', 'mạng xã hội'], ['news', 'media', 'report', 'press', 'public opinion'], ['新闻', '媒体', '记者', '报纸', '传播']],
  [/quốc tế|ngoại giao|toàn cầu/i, ['quốc tế', 'quốc gia', 'ngoại giao', 'thế giới', 'hợp tác', 'chính phủ'], ['international', 'country', 'diploma', 'world', 'cooperat', 'government'], ['国际', '国家', '外交', '世界', '合作', '政府']],
  [/chính sách|chính trị|quản trị môi trường|đánh giá chính sách/i, ['chính sách', 'chính phủ', 'quản lý nhà nước', 'cải cách', 'phát triển'], ['policy', 'government', 'reform', 'develop'], ['政策', '政府', '改革', '发展']],
  [/xã hội|đạo đức|giá trị|bản sắc|cấu trúc/i, ['xã hội', 'đạo đức', 'giá trị', 'con người', 'cộng đồng', 'trách nhiệm'], ['society', 'moral', 'value', 'community', 'responsib'], ['社会', '道德', '价值', '责任']],
  [/dịch thuật|ngôn ngữ|biên tập|viết|diễn thuyết|thuyết trình|tranh luận|đàm phán|hội nghị|báo cáo/i, ['ngôn ngữ', 'dịch', 'viết', 'nói', 'trình bày', 'thảo luận', 'hội nghị', 'báo cáo', 'đàm phán'], ['language', 'translat', 'write', 'speak', 'present', 'discuss', 'conference', 'report', 'negotiat'], ['语言', '翻译', '写', '说', '讨论', '会议', '报告', '谈判', '演讲']],
  [/sinh hoạt|cuối tuần|kế hoạch|đời sống/i, ['sinh hoạt', 'cuối tuần', 'kế hoạch', 'ngủ', 'thức dậy', 'ăn sáng', 'nghỉ ngơi'], ['daily', 'weekend', 'plan', 'sleep', 'wake', 'rest'], ['生活', '周末', '计划', '睡觉', '休息']],
  [/khách hàng|quan hệ công sở|đồng nghiệp/i, ['khách hàng', 'đồng nghiệp', 'quan hệ', 'hợp tác', 'giao tiếp'], ['customer', 'colleague', 'relation', 'cooperat', 'communicat'], ['客户', '同事', '关系', '合作']],
  [/tự động hóa|chế tạo|chuyên ngành/i, ['máy', 'kỹ thuật', 'sản xuất', 'công nghiệp', 'thiết bị', 'tự động'], ['machine', 'technical', 'manufactur', 'industry', 'equipment', 'automat'], ['机器', '技术', '制造', '工业', '设备']],
];

function topicKeywords(topic) {
  const vi = new Set(), en = new Set(), zh = new Set();
  for (const [re, v, e, z] of DOMAINS) if (re.test(topic.titleVi)) { v.forEach((x) => vi.add(x)); e.forEach((x) => en.add(x)); z.forEach((x) => zh.add(x)); }
  topic.titleZh.split(/[、，与和]/).forEach((s) => { if (s.length >= 2) zh.add(s); });
  return { vi: [...vi], en: [...en], zh: [...zh] };
}
function scoreEntry(entry, kw) {
  let s = 0;
  const vi = entry.vi.toLowerCase(), en = entry.en.toLowerCase();
  for (const k of kw.zh) if (entry.hanzi.includes(k)) s += 6;
  for (const k of kw.vi) if (vi.includes(k)) s += 3;
  for (const k of kw.en) if (en.includes(k)) s += 2;
  return s;
}

// ---------- curated grammar pool per band ----------
// [titleVi, patternZh, patternPinyin, explainVi, exZh, exPinyin, exVi, exEn, exDe, errorVi]
const GRAMMAR = {
1: [
['Câu 是: A là B','A 是 B','A shì B','是 nối chủ ngữ với danh từ/cụm danh từ; phủ định 不是, hỏi …吗？','我是越南人。','Wǒ shì Yuènán rén.','Tôi là người Việt Nam.','I am Vietnamese.','Ich bin Vietnamese.','Không dùng 是 trước tính từ: nói 我很高兴, không nói 我是高兴。'],
['Câu 有: có / tồn tại','A 有 B','A yǒu B','有 chỉ sở hữu hoặc tồn tại; phủ định 没有, không dùng 不有.','我有一个朋友。','Wǒ yǒu yí ge péngyou.','Tôi có một người bạn.','I have a friend.','Ich habe einen Freund.','Phủ định của 有 luôn là 没有.'],
['Câu 在: ở đâu / đang làm gì','A 在 + nơi chốn','A zài + dìdiǎn','在 đứng trước nơi chốn; 在 + động từ = đang làm gì.','他在家。','Tā zài jiā.','Anh ấy ở nhà.','He is at home.','Er ist zu Hause.','Không nói 我在是家; 在 đã là động từ chính.'],
['Hỏi với 吗 / 呢','Câu + 吗？/ …呢？','… ma? / … ne?','吗 biến câu trần thuật thành câu hỏi có/không; 呢 hỏi tiếp "còn … thì sao?".','你好吗？','Nǐ hǎo ma?','Bạn khỏe không?','How are you?','Wie geht es dir?','Không dùng 吗 trong câu hỏi đã có từ hỏi 什么/谁/哪儿.'],
['Từ hỏi 什么/谁/哪儿/几/多少','什么/谁/哪儿 + …','shénme / shéi / nǎr','Từ hỏi đứng đúng vị trí của thông tin cần hỏi, trật tự câu giữ nguyên.','这是什么？','Zhè shì shénme?','Đây là cái gì?','What is this?','Was ist das?','Không đảo động từ lên trước chủ ngữ như tiếng Anh.'],
['Lượng từ cơ bản 个/本/杯/件','Số + lượng từ + danh từ','shù + liàngcí + míngcí','Giữa số và danh từ đếm được luôn có lượng từ; 个 là lượng từ mặc định.','我要一杯茶。','Wǒ yào yì bēi chá.','Tôi muốn một cốc trà.','I want a cup of tea.','Ich möchte eine Tasse Tee.','Không nói 一茶 hay 一书; phải có lượng từ.'],
['Trợ từ 的: sở hữu và bổ nghĩa','A 的 B','A de B','的 nối người sở hữu/tính chất với danh từ phía sau.','这是我的书。','Zhè shì wǒ de shū.','Đây là sách của tôi.','This is my book.','Das ist mein Buch.','Quan hệ thân thuộc gần có thể bỏ 的: 我妈妈.'],
['Phủ định 不 và 没','不 + động/tính từ; 没(有) + danh/động từ','bù / méi(yǒu)','不 phủ định hiện tại/thói quen/ý chí; 没 phủ định quá khứ và 有.','我今天不去。','Wǒ jīntiān bú qù.','Hôm nay tôi không đi.','I am not going today.','Ich gehe heute nicht.','Không nói 我不有钱; phải là 我没有钱.'],
['Động từ năng nguyện 想/要/会/能/可以','想/要/会/能 + động từ','xiǎng/yào/huì/néng + dòngcí','想 = muốn (ý định), 要 = muốn/cần (mạnh), 会 = biết làm/sẽ, 能 = có khả năng/điều kiện, 可以 = được phép.','我想学中文。','Wǒ xiǎng xué Zhōngwén.','Tôi muốn học tiếng Trung.','I want to learn Chinese.','Ich möchte Chinesisch lernen.','会 chỉ kỹ năng đã học; 能 chỉ điều kiện cho phép.'],
['Trật tự thời gian – nơi chốn – động từ','Chủ ngữ + thời gian + nơi chốn + động từ','zhǔyǔ + shíjiān + dìdiǎn + dòngcí','Thời gian và nơi chốn đứng trước động từ, ngược với tiếng Việt/Anh.','我明天在家学习。','Wǒ míngtiān zài jiā xuéxí.','Ngày mai tôi học ở nhà.','Tomorrow I will study at home.','Morgen lerne ich zu Hause.','Không nói 我学习在家明天.'],
['了 bước đầu: việc đã xảy ra/thay đổi','Động từ + 了; câu + 了','dòngcí + le','了 sau động từ chỉ việc hoàn thành; 了 cuối câu chỉ tình huống mới/thay đổi.','我吃了饭。','Wǒ chī le fàn.','Tôi đã ăn cơm.','I have eaten.','Ich habe gegessen.','了 không phải dấu quá khứ cho mọi câu; thói quen quá khứ không dùng 了.'],
['Tính từ làm vị ngữ với 很','Chủ ngữ + 很 + tính từ','zhǔyǔ + hěn + xíngróngcí','Tính từ tự làm vị ngữ, thường có 很 (không nhất thiết nghĩa "rất") để câu tự nhiên.','今天很热。','Jīntiān hěn rè.','Hôm nay rất nóng.','It is hot today.','Heute ist es heiß.','Không thêm 是: sai 我是忙, đúng 我很忙.'],
],
2: [
['了 hoàn thành và 了 thay đổi','Động từ + 了 + tân ngữ; …了','dòngcí + le','Phân biệt 了 sau động từ (hoàn thành) và 了 cuối câu (thay đổi trạng thái).','他去北京了。','Tā qù Běijīng le.','Anh ấy đã đi Bắc Kinh rồi.','He has gone to Beijing.','Er ist nach Peking gefahren.','Phủ định việc đã xảy ra dùng 没…: 我没去.'],
['过: kinh nghiệm đã từng','Động từ + 过','dòngcí + guo','过 chỉ kinh nghiệm từng trải qua, không nhấn thời điểm.','我去过中国。','Wǒ qùguo Zhōngguó.','Tôi đã từng đi Trung Quốc.','I have been to China.','Ich war schon in China.','Chưa từng: 没…过 — 我没去过.'],
['正在/在 + động từ: đang diễn ra','(正)在 + động từ (+ 呢)','(zhèng)zài + dòngcí','Chỉ hành động đang diễn ra ngay lúc nói.','他正在打电话。','Tā zhèngzài dǎ diànhuà.','Anh ấy đang gọi điện.','He is on the phone.','Er telefoniert gerade.','Động từ trạng thái (知道, 喜欢) không dùng 正在.'],
['So sánh với 比','A 比 B + tính từ','A bǐ B + xíngróngcí','比 so sánh hơn; mức độ chênh thêm 一点儿/得多 phía sau tính từ.','今天比昨天冷一点儿。','Jīntiān bǐ zuótiān lěng yìdiǎnr.','Hôm nay lạnh hơn hôm qua một chút.','Today is a bit colder than yesterday.','Heute ist es etwas kälter als gestern.','Không thêm 很 trước tính từ sau 比.'],
['一点儿 và 有点儿','一点儿 + danh từ; 有点儿 + tính/động từ','yìdiǎnr / yǒudiǎnr','一点儿 = một ít (lượng); 有点儿 = hơi (cảm nhận, thường tiêu cực).','我有点儿累。','Wǒ yǒudiǎnr lèi.','Tôi hơi mệt.','I am a little tired.','Ich bin etwas müde.','Không nói 有点儿水 để chỉ "một ít nước".'],
['因为…所以…: nguyên nhân – kết quả','因为 A，所以 B','yīnwèi A, suǒyǐ B','Nêu nguyên nhân trước, kết quả sau; có thể chỉ dùng một vế.','因为下雨，所以我没去。','Yīnwèi xià yǔ, suǒyǐ wǒ méi qù.','Vì trời mưa nên tôi không đi.','Because it rained, I did not go.','Weil es regnete, ging ich nicht.','Chủ ngữ hai vế có thể khác nhau; giữ dấu phẩy giữa hai vế.'],
['虽然…但是…: nhượng bộ','虽然 A，但是 B','suīrán A, dànshì B','Mặc dù A nhưng B; 但是 có thể thay bằng 可是/不过.','虽然贵，但是很好。','Suīrán guì, dànshì hěn hǎo.','Mặc dù đắt nhưng rất tốt.','Although it is expensive, it is good.','Obwohl es teuer ist, ist es gut.','Không bỏ cả hai liên từ trong văn viết chuẩn.'],
['把 bước đầu: xử lý tân ngữ','Chủ ngữ + 把 + tân ngữ + động từ + thành phần khác','zhǔyǔ + bǎ + bīnyǔ + dòngcí','把 đưa tân ngữ xác định lên trước động từ khi hành động làm nó thay đổi vị trí/trạng thái.','请把门关上。','Qǐng bǎ mén guānshàng.','Hãy đóng cửa lại.','Please close the door.','Bitte schließen Sie die Tür.','Động từ sau 把 không đứng trơ một mình, cần bổ ngữ/了/宾语 phụ.'],
['被 nhận biết: câu bị động','Tân ngữ + 被 + (người) + động từ + …','bèi','被 đánh dấu chủ thể chịu tác động; thường dùng khi kết quả bất lợi hoặc nhấn tác nhân.','我的手机被他拿走了。','Wǒ de shǒujī bèi tā názǒu le.','Điện thoại của tôi bị anh ấy lấy đi rồi.','My phone was taken by him.','Mein Handy wurde von ihm mitgenommen.','Không dùng 被 cho mọi câu bị động tiếng Việt; nhiều câu Trung không cần 被.'],
['Bổ ngữ kết quả 完/到/好/见','Động từ + 完/到/好/见','dòngcí + wán/dào/hǎo/jiàn','Bổ ngữ kết quả cho biết hành động đạt kết quả gì.','我听懂了。','Wǒ tīngdǒng le.','Tôi nghe hiểu rồi.','I understood (by listening).','Ich habe es verstanden.','Phủ định: 没听懂, không phải 不听懂了.'],
['Bổ ngữ xu hướng 来/去, 上来/下去','Động từ + 来/去; động từ + 上/下/进/出 + 来/去','dòngcí + lái/qù','来 hướng về người nói, 去 hướng ra xa; kết hợp với 上下进出回过起.','他走进来了。','Tā zǒujìnlái le.','Anh ấy bước vào rồi.','He walked in.','Er ist hereingekommen.','Tân ngữ nơi chốn đứng giữa: 回家来, không nói 回来家.'],
['Động từ ly hợp 睡觉/见面/帮忙','Ly hợp: động + tân ngữ nội tại','shuìjiào, jiànmiàn','Động từ ly hợp tách được: 睡一觉, 见了面, 帮个忙; tân ngữ ngoài đi với 跟/给.','我们见过面。','Wǒmen jiànguo miàn.','Chúng tôi đã gặp nhau.','We have met.','Wir haben uns getroffen.','Không nói 见面他; phải là 跟他见面.'],
],
3: [
['把 đầy đủ','把 + tân ngữ xác định + động từ + bổ ngữ/了/địa điểm','bǎ','Dùng khi tân ngữ đã biết và bị xử lý; phủ định/năng nguyện đứng trước 把.','我把作业做完了。','Wǒ bǎ zuòyè zuòwán le.','Tôi làm xong bài tập rồi.','I have finished the homework.','Ich habe die Hausaufgaben erledigt.','Không nói 我把一本书看 (tân ngữ không xác định, động từ trơ).'],
['被 đầy đủ','Chủ thể + 被 + tác nhân + động từ + bổ ngữ','bèi','Nhấn chủ thể chịu tác động; tác nhân có thể lược bỏ.','窗户被风吹开了。','Chuānghu bèi fēng chuīkāi le.','Cửa sổ bị gió thổi mở.','The window was blown open by the wind.','Das Fenster wurde vom Wind geöffnet.','Động từ sau 被 cũng không đứng trơ một mình.'],
['越来越: ngày càng','越来越 + tính/động từ tâm lý','yuè lái yuè','Chỉ mức độ tăng dần theo thời gian.','天气越来越冷了。','Tiānqì yuè lái yuè lěng le.','Thời tiết ngày càng lạnh.','The weather is getting colder and colder.','Das Wetter wird immer kälter.','Không thêm 很: sai 越来越很冷.'],
['越…越…: càng… càng…','越 A 越 B','yuè A yuè B','A tăng thì B tăng theo.','他越学越喜欢中文。','Tā yuè xué yuè xǐhuan Zhōngwén.','Anh ấy càng học càng thích tiếng Trung.','The more he studies, the more he likes Chinese.','Je mehr er lernt, desto mehr mag er Chinesisch.','Hai vế cùng chủ ngữ thường lược chủ ngữ vế hai.'],
['只要/只有…才/就','只要 A 就 B; 只有 A 才 B','zhǐyào…jiù; zhǐyǒu…cái','只要 = chỉ cần (điều kiện đủ); 只有 = chỉ khi (điều kiện cần).','只要努力，就会进步。','Zhǐyào nǔlì, jiù huì jìnbù.','Chỉ cần cố gắng sẽ tiến bộ.','As long as you work hard, you will improve.','Solange du dich anstrengst, wirst du Fortschritte machen.','Không trộn: 只要…才 là sai cặp.'],
['如果/要是…就…: giả định','如果 A，就 B','rúguǒ A, jiù B','Câu điều kiện giả định; 要是 khẩu ngữ hơn.','如果明天下雨，我们就不去了。','Rúguǒ míngtiān xià yǔ, wǒmen jiù bú qù le.','Nếu mai mưa, chúng ta sẽ không đi nữa.','If it rains tomorrow, we will not go.','Wenn es morgen regnet, gehen wir nicht.','就 đứng trước động từ vế kết quả, sau chủ ngữ.'],
['不但…而且…: không những… mà còn','不但 A，而且 B','búdàn A, érqiě B','Tăng tiến; chủ ngữ một người thì đặt sau 不但.','他不但会说中文，而且会写汉字。','Tā búdàn huì shuō Zhōngwén, érqiě huì xiě Hànzì.','Anh ấy không những nói được tiếng Trung mà còn viết được chữ Hán.','He can not only speak Chinese but also write characters.','Er kann nicht nur Chinesisch sprechen, sondern auch Schriftzeichen schreiben.','Chủ ngữ khác nhau thì đặt trước 不但.'],
['连…都/也…: ngay cả… cũng','连 + tân ngữ + 都/也 + động từ','lián…dōu/yě','Nhấn mạnh trường hợp cực đoan vẫn đúng.','他连饭都没吃。','Tā lián fàn dōu méi chī.','Anh ấy ngay cả cơm cũng chưa ăn.','He has not even eaten.','Er hat nicht einmal gegessen.','Phủ định dùng 没/不 trước động từ, sau 都.'],
['Bổ ngữ khả năng 得/不','Động từ + 得/不 + bổ ngữ kết quả/xu hướng','dòngcí + de/bu + bǔyǔ','Chỉ có thể/không thể đạt kết quả: 听得懂 / 听不懂.','我看不懂这个汉字。','Wǒ kànbudǒng zhège Hànzì.','Tôi không đọc hiểu chữ Hán này.','I cannot understand this character.','Ich kann dieses Zeichen nicht lesen.','Hỏi: 听得懂吗？ hoặc 听得懂听不懂？'],
['Bổ ngữ trạng thái 得','Động từ + 得 + cụm tính từ','dòngcí + de','Mô tả mức độ/cách thức hành động đạt được.','他说得很好。','Tā shuō de hěn hǎo.','Anh ấy nói rất tốt.','He speaks very well.','Er spricht sehr gut.','Có tân ngữ: 他说中文说得很好 (lặp động từ).'],
['Câu tồn hiện 有/是/着','Nơi chốn + 有/是/động từ+着 + người/vật','dìdiǎn + yǒu/shì','Mô tả sự tồn tại ở một nơi; 是 chỉ vật duy nhất/xác định.','桌子上有一本书。','Zhuōzi shang yǒu yì běn shū.','Trên bàn có một quyển sách.','There is a book on the table.','Auf dem Tisch liegt ein Buch.','Không nói 在桌子上有一本书 trong câu tồn hiện chuẩn.'],
['是…的: nhấn mạnh chi tiết đã xảy ra','是 + thời gian/nơi/cách thức + động từ + 的','shì…de','Nhấn mạnh khi nào/ở đâu/bằng cách nào việc đã xảy ra.','我是昨天来的。','Wǒ shì zuótiān lái de.','Tôi đến hôm qua.','It was yesterday that I came.','Ich bin gestern gekommen.','Không dùng 是…的 để nhấn mạnh bản thân hành động.'],
],
4: [
['Hệ bổ ngữ tổng hợp','Kết quả / xu hướng / khả năng / trạng thái / mức độ','bǔyǔ','Chọn bổ ngữ theo câu hỏi: đạt gì, hướng nào, có thể không, như thế nào, đến mức nào.','他跑得很快。','Tā pǎo de hěn kuài.','Anh ấy chạy rất nhanh.','He runs very fast.','Er läuft sehr schnell.','Đừng trộn 得 trạng thái với 的 định ngữ và 地 trạng ngữ.'],
['尽管/即使…也…','尽管/即使 A，也 B','jǐnguǎn/jíshǐ…yě','Nhượng bộ: dù A vẫn B; 即使 cho giả định.','即使很忙，他也每天学习。','Jíshǐ hěn máng, tā yě měitiān xuéxí.','Dù rất bận, anh ấy vẫn học mỗi ngày.','Even though he is busy, he studies every day.','Auch wenn er beschäftigt ist, lernt er jeden Tag.','Vế sau thường có 也/还是.'],
['无论/不管…都…','无论 A，都 B','wúlùn…dōu','Bất kể điều kiện nào kết quả vẫn vậy; A thường là câu hỏi lựa chọn.','无论多难，我都要试试。','Wúlùn duō nán, wǒ dōu yào shìshi.','Dù khó thế nào, tôi cũng muốn thử.','No matter how hard it is, I want to try.','Egal wie schwer es ist, ich will es versuchen.','Không dùng 无论 với một điều kiện đơn lẻ đã xác định.'],
['既然…就…','既然 A，就 B','jìrán…jiù','Đã vậy thì…: suy ra kết luận từ tiền đề đã biết.','既然你累了，就休息吧。','Jìrán nǐ lèi le, jiù xiūxi ba.','Đã mệt rồi thì nghỉ đi.','Since you are tired, take a rest.','Da du müde bist, ruh dich aus.','既然 khác 因为: 既然 nhấn suy luận, không chỉ nguyên nhân.'],
['与其…不如…','与其 A，不如 B','yǔqí…bùrú','Thà B còn hơn A: lựa chọn ưu tiên.','与其等他，不如我们先走。','Yǔqí děng tā, bùrú wǒmen xiān zǒu.','Thà chúng ta đi trước còn hơn đợi anh ấy.','Rather than wait for him, we had better go first.','Statt auf ihn zu warten, gehen wir besser zuerst.','Vế 不如 là phương án được chọn.'],
['宁可…也…','宁可 A，也 B','nìngkě…yě','Thà chịu A còn hơn để B xảy ra.','我宁可走路，也不坐那辆车。','Wǒ nìngkě zǒulù, yě bú zuò nà liàng chē.','Tôi thà đi bộ còn hơn ngồi chiếc xe đó.','I would rather walk than take that car.','Ich gehe lieber zu Fuß, als mit diesem Auto zu fahren.','宁可 đọc nìngkě, không đọc níngkě trong cấu trúc này.'],
['甚至 / 尤其','甚至 + cực đoan; 尤其 + nổi bật','shènzhì / yóuqí','甚至 nhấn trường hợp vượt dự đoán; 尤其 nêu trường hợp đặc biệt trong nhóm.','他甚至会说方言。','Tā shènzhì huì shuō fāngyán.','Anh ấy thậm chí nói được phương ngữ.','He can even speak a dialect.','Er kann sogar einen Dialekt sprechen.','尤其 thường đứng đầu câu hoặc trước cụm được nhấn.'],
['于是 / 因此 / 从而','于是/因此/从而 + kết quả','yúshì/yīncǐ/cóngér','于是 kể tiếp sự việc; 因此 suy luận logic; 从而 dẫn kết quả của biện pháp.','他生病了，因此没来上班。','Tā shēngbìng le, yīncǐ méi lái shàngbān.','Anh ấy ốm nên không đi làm.','He was ill, so he did not come to work.','Er war krank und kam deshalb nicht zur Arbeit.','从而 thường dùng trong văn viết, chủ ngữ hai vế giống nhau.'],
['Bị động không 被','Tân ngữ + động từ + bổ ngữ (không tác nhân)','bèidòng jù','Khi tác nhân không quan trọng, tân ngữ làm chủ ngữ mà không cần 被.','作业做完了。','Zuòyè zuòwán le.','Bài tập làm xong rồi.','The homework is done.','Die Hausaufgaben sind erledigt.','Không thêm 被 khi không có tác nhân và không nhấn bị hại.'],
['Định ngữ dài với 的','Cụm dài + 的 + danh từ','dìngyǔ + de','Mệnh đề bổ nghĩa đứng trước danh từ, kết thúc bằng 的.','昨天买的书很好看。','Zuótiān mǎi de shū hěn hǎokàn.','Quyển sách mua hôm qua rất hay.','The book bought yesterday is good.','Das gestern gekaufte Buch ist gut.','Định ngữ quá dài nên tách câu trong khẩu ngữ.'],
['把 với bổ ngữ phức hợp','把 + tân ngữ + động từ + bổ ngữ xu hướng/kết quả + 了','bǎ','Diễn đạt xử lý trọn vẹn: đặt vào, lấy ra, sửa xong.','请把文件发给我。','Qǐng bǎ wénjiàn fā gěi wǒ.','Hãy gửi tài liệu cho tôi.','Please send me the document.','Bitte schicken Sie mir die Datei.','给 + người nhận đứng sau động từ trong cấu trúc này.'],
['一…就… / 刚…就…','一 A 就 B','yí A jiù B','Vừa A là B ngay; nhấn hai việc sát nhau.','他一到家就睡觉。','Tā yí dào jiā jiù shuìjiào.','Anh ấy vừa về nhà là ngủ.','As soon as he gets home, he sleeps.','Sobald er zu Hause ist, schläft er.','Chủ ngữ hai vế có thể khác nhau.'],
],
5: [
['Về 关于/对于/至于','关于/对于/至于 + chủ đề','guānyú/duìyú/zhìyú','关于 giới thiệu chủ đề; 对于 nêu đối tượng chịu tác động/ý kiến; 至于 chuyển chủ đề.','关于这个问题，我们明天讨论。','Guānyú zhège wèntí, wǒmen míngtiān tǎolùn.','Về vấn đề này, mai chúng ta thảo luận.','We will discuss this issue tomorrow.','Über dieses Problem sprechen wir morgen.','对于 không thay 关于 khi chỉ giới thiệu chủ đề tài liệu.'],
['所 / 之 / 而 / 以 (văn viết)','所 + động từ; 之 + danh từ','suǒ/zhī/ér/yǐ','Từ văn viết: 所… = cái mà…; 之 ≈ 的; 而 nối tương phản/tiếp nối; 以 = bằng/để.','这是我所知道的。','Zhè shì wǒ suǒ zhīdào de.','Đây là điều tôi biết.','This is what I know.','Das ist, was ich weiß.','Không lạm dụng trong khẩu ngữ hằng ngày.'],
['令/使/让: khiến cho','令/使/让 + người + tính/động từ','lìng/shǐ/ràng','Cấu trúc khiến dịch: làm cho ai cảm thấy/làm gì; 令 trang trọng.','这个消息令人高兴。','Zhège xiāoxi lìng rén gāoxìng.','Tin này khiến người ta vui.','This news makes people happy.','Diese Nachricht macht einen froh.','让 còn nghĩa cho phép; phân biệt theo ngữ cảnh.'],
['Câu không chủ ngữ','Động từ + tân ngữ (thông báo/yêu cầu)','wú zhǔ jù','Dùng trong thông báo, khẩu hiệu, yêu cầu chung.','禁止吸烟。','Jìnzhǐ xīyān.','Cấm hút thuốc.','No smoking.','Rauchen verboten.','Không dùng cho câu kể cá nhân thông thường.'],
['Rút gọn và tỉnh lược','Lược chủ ngữ/tân ngữ đã rõ','shěnglüè','Văn viết và khẩu ngữ lược thành phần lặp khi ngữ cảnh rõ.','他来了吗？——来了。','Tā lái le ma? — Lái le.','Anh ấy đến chưa? — Đến rồi.','Has he come? — Yes.','Ist er gekommen? — Ja.','Lược quá mức gây mơ hồ trong văn bản chính thức.'],
['Liên từ trang trọng 然而/此外/总之','然而/此外/总之 + câu','ránér/cǐwài/zǒngzhī','然而 = tuy nhiên; 此外 = ngoài ra; 总之 = tóm lại.','方法很多，总之要坚持。','Fāngfǎ hěn duō, zǒngzhī yào jiānchí.','Cách thì nhiều, tóm lại phải kiên trì.','There are many methods; in short, persist.','Es gibt viele Methoden; kurz gesagt: dranbleiben.','Các từ này thuộc văn viết/trình bày, ít dùng khi tán gẫu.'],
['Collocation động–tân','Động từ + tân ngữ cố định','dòng-bīn dāpèi','Nhiều động từ chỉ đi với nhóm tân ngữ nhất định: 解决问题, 提高水平.','我们要提高效率。','Wǒmen yào tígāo xiàolǜ.','Chúng ta cần nâng cao hiệu quả.','We need to improve efficiency.','Wir müssen die Effizienz steigern.','Không dịch từng chữ từ tiếng Việt khi chọn động từ.'],
['Collocation phó từ–động từ','副词 + 动词 cố định','fùcí dāpèi','Phó từ đi cặp cố định: 充分利用, 严格遵守, 积极参加.','请严格遵守规定。','Qǐng yángé zūnshǒu guīdìng.','Hãy tuân thủ nghiêm quy định.','Please strictly follow the rules.','Bitte halten Sie sich strikt an die Regeln.','Học theo cụm, không học phó từ rời.'],
['Bị động văn viết 受/遭到/予以','受/遭到 + danh từ động tác','shòu/zāodào','Văn viết dùng 受欢迎, 遭到批评 thay cho 被 + động từ.','这个计划受到大家欢迎。','Zhège jìhuà shòudào dàjiā huānyíng.','Kế hoạch này được mọi người hoan nghênh.','This plan is welcomed by everyone.','Dieser Plan wird von allen begrüßt.','遭到 thường mang nghĩa tiêu cực.'],
['Mệnh đề quan hệ và 的 lồng nhau','[Cụm + 的] + danh từ','dìngyǔ','Định ngữ mệnh đề lồng nhau trong văn viết; đọc từ danh từ chính ngược lên.','参加会议的人很多。','Cānjiā huìyì de rén hěn duō.','Người tham dự hội nghị rất nhiều.','Many people attended the meeting.','Viele Leute nahmen an der Sitzung teil.','Khẩu ngữ nên tách thành hai câu ngắn.'],
['Số lượng và tỷ lệ','百分之 + số; 占 + tỷ lệ','bǎi fēn zhī','Đọc phần trăm và tỷ lệ trong báo cáo.','成功率占百分之八十。','Chénggōnglǜ zhàn bǎi fēn zhī bāshí.','Tỷ lệ thành công chiếm 80%.','The success rate is 80 percent.','Die Erfolgsquote beträgt 80 Prozent.','百分之八十 đọc đủ, không đọc 八十% trong văn nói chuẩn.'],
['Trích dẫn và thuật lại','据…说 / …表示 / …认为','jù…shuō','Thuật lại nguồn tin/ý kiến trong báo chí và báo cáo.','据报道，会议已经结束。','Jù bàodào, huìyì yǐjīng jiéshù.','Theo tin đưa, hội nghị đã kết thúc.','According to reports, the meeting has ended.','Berichten zufolge ist die Sitzung beendet.','Phân biệt ý kiến nguồn với ý kiến người nói.'],
],
6: [
['Thành ngữ bốn chữ','成语 trong câu','chéngyǔ','Thành ngữ nén nghĩa; dùng đúng ngữ cảnh và sắc thái, không chèn mọi câu.','他做事一丝不苟。','Tā zuòshì yìsī-bùgǒu.','Anh ấy làm việc tỉ mỉ không cẩu thả.','He is meticulous in his work.','Er arbeitet sehr gewissenhaft.','Nhiều thành ngữ không tách chữ ra dịch từng phần.'],
['Quán ngữ khẩu ngữ','惯用语','guànyòngyǔ','Cụm cố định khẩu ngữ: 开玩笑, 没关系, 不好意思.','不好意思，我来晚了。','Bù hǎoyìsi, wǒ láiwǎn le.','Xin lỗi, tôi đến muộn.','Sorry, I am late.','Entschuldigung, ich bin zu spät.','Quán ngữ mang sắc thái xã hội, học cả tình huống dùng.'],
['Câu phức nhiều tầng','Mệnh đề lồng mệnh đề','fùjù','Câu dài văn viết: xác định động từ chính và quan hệ các mệnh đề.','他提出的方案得到了大家的支持。','Tā tíchū de fāngàn dédào le dàjiā de zhīchí.','Phương án anh ấy đề xuất nhận được sự ủng hộ của mọi người.','The plan he proposed won everyone’s support.','Der von ihm vorgeschlagene Plan erhielt die Unterstützung aller.','Đọc câu dài bằng cách tìm danh từ chính trước.'],
['Tỉnh lược văn viết','省略 và hàm ý','shěnglüè','Văn viết lược chủ ngữ nối tiếp; hàm ý qua liên kết đoạn.','会议讨论了预算，并通过了新方案。','Huìyì tǎolùn le yùsuàn, bìng tōngguò le xīn fāngàn.','Hội nghị thảo luận ngân sách và thông qua phương án mới.','The meeting discussed the budget and passed the new plan.','Die Sitzung besprach das Budget und verabschiedete den neuen Plan.','并 nối hai động từ cùng chủ ngữ trong văn viết.'],
['Tu từ: đối ngẫu và lặp','排比 / 对偶','páibǐ/duìǒu','Lặp cấu trúc song song tạo nhịp trong diễn thuyết/văn viết.','学习需要耐心，也需要方法。','Xuéxí xūyào nàixīn, yě xūyào fāngfǎ.','Học tập cần kiên nhẫn, cũng cần phương pháp.','Learning needs patience and also method.','Lernen braucht Geduld und auch Methode.','Không dùng tu từ nặng trong email công việc ngắn.'],
['Sắc thái phó từ 居然/竟然/偏偏','居然/竟然/偏偏 + việc ngoài dự đoán','jūrán/jìngrán/piānpiān','Nhấn sự việc trái dự đoán hoặc trái ý muốn.','他居然忘了开会。','Tā jūrán wàng le kāihuì.','Anh ấy vậy mà quên họp.','He actually forgot the meeting.','Er hat die Sitzung tatsächlich vergessen.','偏偏 còn mang sắc thái bực mình.'],
['Cấu trúc nhấn mạnh 正是/恰恰','正是/恰恰 + điểm nhấn','zhèngshì/qiàqià','Khẳng định đúng điểm mấu chốt.','这正是问题的关键。','Zhè zhèngshì wèntí de guānjiàn.','Đây chính là mấu chốt của vấn đề.','This is exactly the key to the problem.','Das ist genau der Kern des Problems.','恰恰 ngược lại: 恰恰相反.'],
['Điều kiện văn viết 倘若/假使','倘若/假使 A，则 B','tǎngruò/jiǎshǐ','Giả định trang trọng trong văn viết.','倘若计划改变，我们会通知大家。','Tǎngruò jìhuà gǎibiàn, wǒmen huì tōngzhī dàjiā.','Nếu kế hoạch thay đổi, chúng tôi sẽ thông báo mọi người.','If the plan changes, we will inform everyone.','Falls sich der Plan ändert, informieren wir alle.','Khẩu ngữ dùng 如果 là đủ.'],
['Nhượng bộ văn viết 固然/诚然','固然 A，但 B','gùrán','Thừa nhận một mặt rồi chuyển ý.','这个方法固然好，但成本太高。','Zhège fāngfǎ gùrán hǎo, dàn chéngběn tài gāo.','Phương pháp này tuy tốt nhưng chi phí quá cao.','This method is good, but the cost is too high.','Diese Methode ist zwar gut, aber zu teuer.','固然 thường đi với 但/但是/可是.'],
['Danh hóa động tác','动词 + 的 + 名词 / 进行 + 名词','míngcíhuà','Văn viết danh hóa: 进行讨论, 作出决定.','我们进行了讨论。','Wǒmen jìnxíng le tǎolùn.','Chúng tôi đã tiến hành thảo luận.','We held a discussion.','Wir führten eine Diskussion.','Không lạm dụng 进行 với mọi động từ.'],
['Liên kết đoạn 首先/其次/最后','首先…其次…最后…','shǒuxiān/qícì/zuìhòu','Sắp xếp lập luận trong bài viết/thuyết trình.','首先要明确目标，其次制定计划。','Shǒuxiān yào míngquè mùbiāo, qícì zhìdìng jìhuà.','Trước hết làm rõ mục tiêu, tiếp theo lập kế hoạch.','First clarify the goal, then make a plan.','Zuerst das Ziel klären, dann den Plan erstellen.','其次 không dùng khi chỉ có hai ý đơn giản khẩu ngữ.'],
['Phân biệt 近义词 theo sắc thái','近义词辨析','jìnyìcí','Từ gần nghĩa khác nhau ở đối tượng, sắc thái, văn phong: 希望/愿望, 参加/参与.','他积极参与讨论。','Tā jījí cānyù tǎolùn.','Anh ấy tích cực tham gia thảo luận.','He actively participates in the discussion.','Er beteiligt sich aktiv an der Diskussion.','参与 trang trọng và sâu hơn 参加.'],
],
7: [
['Văn phong chuyên nghiệp','正式语体','zhèngshì yǔtǐ','Chọn từ trang trọng theo quan hệ và kênh giao tiếp: 请您确认 thay 你看看.','请您确认这份文件。','Qǐng nín quèrèn zhè fèn wénjiàn.','Xin ngài xác nhận tài liệu này.','Please confirm this document.','Bitte bestätigen Sie dieses Dokument.','Quá trang trọng với đồng nghiệp thân thiết gây xa cách.'],
['Thuật ngữ và định nghĩa','所谓…是指…','suǒwèi…shì zhǐ','Định nghĩa thuật ngữ trong báo cáo/bài giảng.','所谓效率，是指单位时间的产出。','Suǒwèi xiàolǜ, shì zhǐ dānwèi shíjiān de chǎnchū.','Hiệu quả là sản lượng trên đơn vị thời gian.','Efficiency means output per unit of time.','Effizienz bedeutet Output pro Zeiteinheit.','Định nghĩa phải ngắn và không vòng tròn.'],
['Lập luận nhân quả nhiều bước','由于…，加之…，因而…','yóuyú…jiāzhī…yīnér','Chuỗi nguyên nhân trong phân tích.','由于成本上升，加之需求下降，利润因而减少。','Yóuyú chéngběn shàngshēng, jiāzhī xūqiú xiàjiàng, lìrùn yīnér jiǎnshǎo.','Do chi phí tăng, cộng thêm nhu cầu giảm, lợi nhuận vì thế giảm.','As costs rose and demand fell, profits decreased.','Da die Kosten stiegen und die Nachfrage sank, gingen die Gewinne zurück.','加之 chỉ thêm nguyên nhân cùng chiều.'],
['Dữ kiện và dẫn nguồn','数据显示 / 研究表明','shùjù xiǎnshì','Đưa số liệu vào lập luận có nguồn.','数据显示，销量增长了百分之十。','Shùjù xiǎnshì, xiāoliàng zēngzhǎng le bǎi fēn zhī shí.','Dữ liệu cho thấy doanh số tăng 10%.','Data show sales grew by 10 percent.','Die Daten zeigen, dass der Umsatz um 10 Prozent stieg.','Không nêu số liệu không nguồn trong báo cáo.'],
['Đề xuất và kiến nghị','建议 + động từ; 有必要…','jiànyì','Đưa kiến nghị lịch sự, có mức độ.','我建议先做小规模测试。','Wǒ jiànyì xiān zuò xiǎo guīmó cèshì.','Tôi đề xuất thử nghiệm quy mô nhỏ trước.','I suggest a small-scale test first.','Ich schlage zuerst einen Test in kleinem Maßstab vor.','建议 sau là động từ, không phải câu mệnh lệnh trực tiếp.'],
['Phản biện lịch sự','诚然…，不过…','chéngrán…búguò','Thừa nhận điểm đúng của đối phương rồi phản biện.','诚然成本较高，不过长期收益更大。','Chéngrán chéngběn jiào gāo, búguò chángqī shōuyì gèng dà.','Đúng là chi phí cao, nhưng lợi ích dài hạn lớn hơn.','Admittedly the cost is high, but long-term gains are greater.','Zwar sind die Kosten hoch, aber der langfristige Nutzen ist größer.','Tránh phủ định thẳng thừng trong đàm phán.'],
['Tóm tắt và khái quát','概括而言 / 综上所述','gàikuò ér yán','Khái quát sau khi trình bày chi tiết.','综上所述，该方案可行。','Zōngshàng suǒshù, gāi fāngàn kěxíng.','Tóm lại, phương án này khả thi.','In summary, this plan is feasible.','Zusammenfassend ist dieser Plan machbar.','综上所述 chỉ dùng ở kết luận.'],
['Dịch thuật: giữ thuật ngữ nhất quán','术语一致性','shùyǔ yízhìxìng','Một thuật ngữ một cách dịch trong toàn văn bản.','翻译时要保持术语一致。','Fānyì shí yào bǎochí shùyǔ yízhì.','Khi dịch phải giữ thuật ngữ nhất quán.','Keep terminology consistent when translating.','Beim Übersetzen die Terminologie einheitlich halten.','Lập bảng thuật ngữ trước khi dịch dài.'],
['Câu dài báo cáo: chủ ngữ trừu tượng','抽象主语 + 动词','chōuxiàng zhǔyǔ','Chủ ngữ trừu tượng: 发展带来机遇.','技术的发展带来了新的机遇。','Jìshù de fāzhǎn dài lái le xīn de jīyù.','Sự phát triển công nghệ mang lại cơ hội mới.','Technological development has brought new opportunities.','Die technische Entwicklung hat neue Chancen gebracht.','Tránh chuỗi 的 quá dài làm mờ chủ ngữ.'],
['Mức độ chắc chắn 势必/未必/恐怕','势必/未必/恐怕','shìbì/wèibì/kǒngpà','Đánh dấu mức chắc chắn của dự đoán.','价格未必会下降。','Jiàgé wèibì huì xiàjiàng.','Giá chưa chắc sẽ giảm.','Prices may not necessarily fall.','Die Preise werden nicht unbedingt sinken.','恐怕 mang lo ngại, không chỉ dự đoán trung tính.'],
['So sánh chuyên sâu 相比之下/与…相比','与 A 相比，B…','yǔ A xiāngbǐ','So sánh hai đối tượng trong phân tích.','与去年相比，今年的产量更高。','Yǔ qùnián xiāngbǐ, jīnnián de chǎnliàng gèng gāo.','So với năm ngoái, sản lượng năm nay cao hơn.','Compared with last year, output is higher this year.','Im Vergleich zum Vorjahr ist die Produktion höher.','相比之下 đứng đầu câu khi đối tượng đã rõ.'],
['Kết cấu song song trong báo cáo','并列结构','bìngliè jiégòu','Các thành phần song song cùng loại ngữ pháp.','我们要提高质量、降低成本、缩短周期。','Wǒmen yào tígāo zhìliàng, jiàngdī chéngběn, suōduǎn zhōuqī.','Chúng ta cần nâng chất lượng, giảm chi phí, rút ngắn chu kỳ.','We must raise quality, cut costs and shorten cycles.','Wir müssen die Qualität erhöhen, Kosten senken und Zyklen verkürzen.','Song song lệch loại từ làm câu mất cân đối.'],
],
8: [
['Hàm ý và lập trường','言外之意 / 立场','yánwài zhī yì','Nhận ra hàm ý, lập trường qua chọn từ và cấu trúc.','他的话里有明显的保留。','Tā de huà lǐ yǒu míngxiǎn de bǎoliú.','Lời anh ấy có sự dè dặt rõ ràng.','His words show clear reservations.','Seine Worte zeigen deutliche Vorbehalte.','Không suy diễn hàm ý khi chưa có bằng chứng ngôn ngữ.'],
['Sắc thái trang trọng/khẩu ngữ','语体转换','yǔtǐ zhuǎnhuàn','Chuyển đổi cùng nội dung giữa khẩu ngữ và văn viết.','该问题尚待进一步研究。','Gāi wèntí shàng dài jìnyíbù yánjiū.','Vấn đề này còn cần nghiên cứu thêm.','This issue requires further study.','Dieses Problem bedarf weiterer Forschung.','尚待 là văn viết; khẩu ngữ nói 还需要再研究.'],
['Lập luận học thuật: luận điểm–bằng chứng','论点 / 论据 / 论证','lùndiǎn/lùnjù/lùnzhèng','Cấu trúc lập luận: nêu điểm, đưa chứng cứ, nối logic.','这一观点缺乏足够的证据支持。','Zhè yí guāndiǎn quēfá zúgòu de zhèngjù zhīchí.','Quan điểm này thiếu bằng chứng đủ mạnh.','This view lacks sufficient evidence.','Dieser Ansicht fehlt ausreichende Evidenz.','Bằng chứng phải liên quan trực tiếp luận điểm.'],
['Giới hạn và điều kiện áp dụng','在…条件下 / 就…而言','zài…tiáojiàn xià','Giới hạn phạm vi kết luận.','就目前的数据而言，结论是可靠的。','Jiù mùqián de shùjù ér yán, jiélùn shì kěkào de.','Xét dữ liệu hiện tại, kết luận là đáng tin.','As far as current data go, the conclusion is reliable.','Nach den vorliegenden Daten ist die Schlussfolgerung zuverlässig.','Không mở rộng kết luận vượt phạm vi dữ kiện.'],
['Phê bình và đánh giá','评价 / 批评 / 质疑','píngjià/pīpíng/zhìyí','Đánh giá có tiêu chí, phân biệt phê bình tác phẩm và công kích cá nhân.','这篇评论提出了有力的质疑。','Zhè piān pínglùn tíchū le yǒulì de zhìyí.','Bài bình luận này đưa ra chất vấn mạnh mẽ.','This review raises powerful questions.','Diese Rezension wirft starke Fragen auf.','质疑 cần nêu căn cứ cụ thể.'],
['Khái niệm trừu tượng và ẩn dụ','隐喻','yǐnyù','Ẩn dụ trong văn học/truyền thông và cách diễn giải.','时间是一条河。','Shíjiān shì yì tiáo hé.','Thời gian là một dòng sông.','Time is a river.','Die Zeit ist ein Fluss.','Dịch ẩn dụ giữ hình ảnh khi văn hóa đích hiểu được.'],
['Dịch thuật ngữ chuyên ngành','术语翻译策略','shùyǔ fānyì','Chiến lược dịch: tương đương sẵn có, phiên âm + chú giải, dịch mô tả.','新术语需要统一译法。','Xīn shùyǔ xūyào tǒngyī yìfǎ.','Thuật ngữ mới cần cách dịch thống nhất.','New terms need a unified translation.','Neue Begriffe brauchen eine einheitliche Übersetzung.','Ghi chú thuật ngữ lần đầu xuất hiện.'],
['Đàm phán: nhượng bộ có điều kiện','如果贵方…，我方可以…','rúguǒ guìfāng','Đưa nhượng bộ gắn điều kiện, giữ thể diện hai bên.','如果贵方能提前付款，我方可以降低价格。','Rúguǒ guìfāng néng tíqián fùkuǎn, wǒfāng kěyǐ jiàngdī jiàgé.','Nếu quý phía thanh toán sớm, phía chúng tôi có thể giảm giá.','If you can pay early, we can lower the price.','Wenn Sie früher zahlen können, können wir den Preis senken.','贵方/我方 là xưng hô đàm phán trang trọng.'],
['Diễn thuyết: mở đầu và chuyển đoạn','各位… / 接下来…','gèwèi/jiē xiàlái','Cấu trúc bài nói: chào, nêu lộ trình, chuyển đoạn, kết.','接下来，我谈第二个问题。','Jiē xiàlái, wǒ tán dì-èr ge wèntí.','Tiếp theo, tôi nói vấn đề thứ hai.','Next, I will discuss the second issue.','Als Nächstes bespreche ich das zweite Problem.','Báo trước cấu trúc giúp người nghe theo dõi.'],
['Phương pháp nghiên cứu','样本 / 变量 / 显著','yàngběn/biànliàng/xiǎnzhù','Từ vựng phương pháp: mẫu, biến, ý nghĩa thống kê.','样本量太小，结论不显著。','Yàngběnliàng tài xiǎo, jiélùn bù xiǎnzhù.','Cỡ mẫu quá nhỏ, kết luận không có ý nghĩa thống kê.','The sample is too small; the result is not significant.','Die Stichprobe ist zu klein; das Ergebnis ist nicht signifikant.','显著 trong thống kê khác nghĩa "rõ rệt" thông thường.'],
['Chính sách: đánh giá tác động','影响评估','yǐngxiǎng pínggū','Đánh giá tác động, chi phí–lợi ích, nhóm chịu ảnh hưởng.','政策实施前应评估其影响。','Zhèngcè shíshī qián yīng pínggū qí yǐngxiǎng.','Trước khi thực thi chính sách cần đánh giá tác động.','Policy impact should be assessed before implementation.','Vor der Umsetzung sollte die Wirkung der Politik bewertet werden.','其 là đại từ văn viết chỉ "của nó".'],
['Văn bản pháp lý: nghĩa vụ và quyền','应当 / 不得 / 有权','yīngdāng/bùdé/yǒuquán','Ngôn ngữ quy phạm: phải, không được, có quyền.','任何人不得侵犯他人的权利。','Rènhé rén bùdé qīnfàn tārén de quánlì.','Không ai được xâm phạm quyền của người khác.','No one may infringe on the rights of others.','Niemand darf die Rechte anderer verletzen.','不得 mạnh hơn 不能 trong văn bản quy phạm.'],
],
9: [
['Phong cách tác giả và giọng văn','文风 / 语气','wénfēng/yǔqì','Nhận diện và tái tạo phong cách khi viết/dịch.','他的文风简洁而有力。','Tā de wénfēng jiǎnjié ér yǒulì.','Văn phong của anh ấy súc tích mà mạnh mẽ.','His style is concise and powerful.','Sein Stil ist knapp und kraftvoll.','简洁而有力: 而 nối hai tính chất bổ sung.'],
['Tu từ nâng cao: phản ngữ, câu hỏi tu từ','反语 / 反问','fǎnyǔ/fǎnwèn','Nhận ra mỉa mai và câu hỏi tu từ trong văn bản.','难道这就是所谓的公平吗？','Nándào zhè jiùshì suǒwèi de gōngpíng ma?','Lẽ nào đây là cái gọi là công bằng?','Is this what is called fairness?','Ist das etwa Fairness?','难道…吗？ thường hàm ý phủ định mạnh.'],
['Lập luận triết học: tiền đề và suy luận','前提 / 推论 / 谬误','qiántí/tuīlùn/miùwù','Phân tích cấu trúc lập luận và ngụy biện.','这个推论的前提并不成立。','Zhège tuīlùn de qiántí bìng bù chénglì.','Tiền đề của suy luận này không đứng vững.','The premise of this argument does not hold.','Die Prämisse dieses Arguments hält nicht stand.','并不 nhấn phủ định trước phán đoán.'],
['Dịch văn học: nhịp và hình ảnh','文学翻译','wénxué fānyì','Giữ nhịp, hình ảnh, giọng kể khi dịch văn học.','译文保留了原文的节奏。','Yìwén bǎoliú le yuánwén de jiézòu.','Bản dịch giữ được nhịp của nguyên tác.','The translation preserves the rhythm of the original.','Die Übersetzung bewahrt den Rhythmus des Originals.','Không dịch từng chữ khi phá nhịp câu đích.'],
['Biên tập: mạch lạc và nhất quán','连贯 / 一致','liánguàn/yízhì','Kiểm tra mạch lạc đoạn, nhất quán thuật ngữ/xưng hô/thì.','编辑要保证全文术语一致。','Biānjí yào bǎozhèng quánwén shùyǔ yízhì.','Biên tập phải bảo đảm thuật ngữ toàn văn nhất quán.','Editors must ensure consistent terminology.','Redakteure müssen einheitliche Terminologie sichern.','Đọc to để phát hiện câu gãy nhịp.'],
['Diễn thuyết phức tạp: khung và tái khung','框架 / 重新定义','kuàngjià','Định khung vấn đề và tái định khung trong tranh biện.','我们需要重新定义这个问题。','Wǒmen xūyào chóngxīn dìngyì zhège wèntí.','Chúng ta cần định nghĩa lại vấn đề này.','We need to redefine this problem.','Wir müssen dieses Problem neu definieren.','Tái khung phải nêu lý do, không chỉ đổi tên gọi.'],
['Đàm phán phức tạp: lợi ích và phương án','利益 / 方案 / 底线','lìyì/fāngàn/dǐxiàn','Phân biệt lập trường và lợi ích, chuẩn bị phương án thay thế.','谈判的关键是找到共同利益。','Tánpàn de guānjiàn shì zhǎodào gòngtóng lìyì.','Mấu chốt đàm phán là tìm lợi ích chung.','The key to negotiation is finding common interests.','Der Schlüssel zur Verhandlung ist das gemeinsame Interesse.','底线 là giới hạn không nhượng bộ.'],
['Tổng hợp liên ngành','跨学科综合','kuàxuékē','Kết hợp khái niệm nhiều ngành, tránh dùng sai thuật ngữ ngành khác.','这一问题需要跨学科研究。','Zhè yí wèntí xūyào kuàxuékē yánjiū.','Vấn đề này cần nghiên cứu liên ngành.','This problem requires interdisciplinary research.','Dieses Problem erfordert interdisziplinäre Forschung.','Nêu rõ đóng góp từng ngành.'],
['Ngôn ngữ và nhận thức','语言与认知','yǔyán yǔ rènzhī','Thảo luận quan hệ ngôn ngữ–tư duy có dẫn chứng.','语言影响我们认识世界的方式。','Yǔyán yǐngxiǎng wǒmen rènshi shìjiè de fāngshì.','Ngôn ngữ ảnh hưởng cách chúng ta nhận thức thế giới.','Language influences how we perceive the world.','Sprache beeinflusst, wie wir die Welt wahrnehmen.','Tránh khẳng định tuyệt đối về thuyết tương đối ngôn ngữ.'],
['Đạo đức ứng dụng: cân bằng giá trị','价值冲突 / 权衡','jiàzhí chōngtū/quánhéng','Cân nhắc xung đột giá trị trong quyết định.','我们必须权衡效率与公平。','Wǒmen bìxū quánhéng xiàolǜ yǔ gōngpíng.','Chúng ta phải cân bằng hiệu quả và công bằng.','We must balance efficiency and fairness.','Wir müssen Effizienz und Fairness abwägen.','权衡 A 与 B là cấu trúc cố định.'],
['Dự báo và kịch bản tương lai','预测 / 情景','yùcè/qíngjǐng','Dự báo có điều kiện, nêu giả định và độ bất định.','未来充满不确定性。','Wèilái chōngmǎn bù quèdìngxìng.','Tương lai đầy bất định.','The future is full of uncertainty.','Die Zukunft ist voller Unsicherheit.','Dự báo tốt nêu khoảng và giả định.'],
['Chuẩn mực học thuật và trích dẫn','学术规范 / 引用','xuéshù guīfàn/yǐnyòng','Trích dẫn, ghi nguồn, tránh đạo văn.','引用他人观点必须注明出处。','Yǐnyòng tārén guāndiǎn bìxū zhùmíng chūchù.','Trích dẫn quan điểm người khác phải ghi nguồn.','Citing others requires noting the source.','Beim Zitieren muss die Quelle angegeben werden.','注明出处 là cụm cố định học thuật.'],
],
};

// ---------- vocab enrichment heuristics (labelled in output) ----------
const PRONOUNS = new Set(['我','你','他','她','它','我们','你们','他们','她们','自己','大家','谁','什么','哪','哪儿','哪里','这','那','这些','那些','您']);
const CONJ = new Set(['和','跟','与','及','而','但','但是','因为','所以','如果','虽然','或者','还是','不但','而且','只要','只有','无论','尽管','即使','于是','因此','然而','此外']);
const PREP = new Set(['在','从','到','对','给','把','被','让','向','往','离','比','为了','关于','对于','按照','根据','通过','除了']);
const PHRASES = new Set(['你好','您好','谢谢','再见','对不起','没关系','不客气','请问','早上好','晚上好','晚安','不好意思','没问题','当然','真的','是的','不是','不要','可以','好的','行','嗯','哦','喂','恭喜','祝贺','欢迎','加油','小心','没事','算了','随便','一定','可能','应该','必须','愿意','希望']);
const ADJECTIVES = new Set(['好','大','小','多','少','高','低','长','短','新','旧','热','冷','忙','累','快','慢','早','晚','远','近','贵','便宜','难','容易','重要','漂亮','好看','好吃','好听','高兴','快乐','难过','生气','害怕','紧张','安静','干净','脏','舒服','健康','年轻','老','强','弱','聪明','努力','认真','简单','复杂','清楚','方便','安全','危险','有名','普通','特别','相同','不同','合适','满意','失望','惊讶','奇怪','有趣','无聊','幸福','痛苦','自由','公平','正确','错误','真实','虚假','美丽','丑','胖','瘦','饿','渴','饱','疼','痒','湿','干','亮','暗','轻','重','硬','软','满','空','深','浅','宽','窄','厚','薄','圆','方','直','弯','急','慢','忙碌','空闲','成功','失败','富','穷','贵重','便宜','热闹','冷清','现代','传统','国际','国内','公共','私人','正式','非正式']);
const NUM = new Set(['一','二','三','四','五','六','七','八','九','十','百','千','万','亿','两','半','第','零']);
function inferPos(e) {
  const en = e.en.toLowerCase(), vi = e.vi.toLowerCase(), de = e.de;
  if (PRONOUNS.has(e.hanzi)) return ['pronoun', 'curated-set'];
  if (CONJ.has(e.hanzi)) return ['conjunction', 'curated-set'];
  if (PREP.has(e.hanzi)) return ['preposition', 'curated-set'];
  if (NUM.has(e.hanzi)) return ['numeral', 'curated-set'];
  if (/classifier|measure word/.test(en) || vi.includes('lượng từ')) return ['measure-word', 'gloss'];
  if (/\(.*particle|sentence ending|interjection/.test(en) || vi.includes('trợ từ') || vi.includes('thán từ')) return ['particle', 'gloss'];
  if (/^(der|die|das) /.test(de)) return ['noun', 'gloss-de-article'];
  if (PHRASES.has(e.hanzi)) return ['phrase', 'curated-set'];
  if (ADJECTIVES.has(e.hanzi)) return ['adjective', 'curated-set'];
  if (en.startsWith('to be ')) return ['adjective', 'gloss-en'];
  if (en.startsWith('to ')) return ['verb', 'gloss-en'];
  if (en.endsWith('ly') && !en.includes(' ')) return ['adverb', 'gloss-en'];
  if (/^(very|already|also|still|just|often|always|together|really|quite|too|more|most|not|no longer)/.test(en)) return ['adverb', 'gloss-en'];
  if (vi.startsWith('rất ') || vi.startsWith('đã ') || vi.startsWith('đang ') || vi.startsWith('cũng ')) return ['adverb', 'gloss-vi'];
  return ['noun/adjective (heuristic)', 'fallback'];
}
const MEASURE_RULES = [
  [/书|杂志|词典|小说|教材/, '本 (běn)'], [/车|自行车/, '辆 (liàng)'], [/飞机/, '架 (jià)'], [/船/, '艘 (sōu)'],
  [/衣服|外套|衬衫|毛衣|事/, '件 (jiàn)'], [/裤子|裙子/, '条 (tiáo)'], [/鞋|袜子|手套/, '双 (shuāng)'],
  [/花/, '朵 (duǒ)'], [/树/, '棵 (kē)'], [/河|路|桥|鱼|狗|蛇/, '条 (tiáo)'], [/猫|鸟|马|羊|猪|鸡|鸭|动物/, '只 (zhī)'],
  [/山|楼|桥|城市/, '座 (zuò)'], [/电脑|机器|电视/, '台 (tái)'], [/手机|电话/, '部 (bù)'], [/电影/, '部 (bù)'],
  [/歌/, '首 (shǒu)'], [/画|照片|纸|票|桌子|床/, '张 (zhāng)'], [/门|窗户/, '扇 (shàn)'], [/房间|教室|办公室/, '间 (jiān)'],
  [/课/, '节 (jié)'], [/老师|医生|客人|朋友|学生|人/, '位 (wèi) / 个 (ge)'], [/茶|水|咖啡|酒|牛奶/, '杯 (bēi)'],
  [/瓶/, '瓶 (píng)'], [/盒/, '盒 (hé)'], [/问题|办法|方法|苹果|鸡蛋|国家|学校|公司|城市/, '个 (ge)'],
  [/语言|方法|情况|颜色/, '种 (zhǒng)'], [/文章|新闻|消息/, '篇 (piān)'], [/信/, '封 (fēng)'], [/药/, '种 (zhǒng)'],
];
function inferMeasure(e, pos) {
  if (!pos.startsWith('noun')) return null;
  for (const [re, m] of MEASURE_RULES) if (re.test(e.hanzi)) return m;
  return null; // unknown: reported as missing, never invented
}
const firstSense = (s) => s.split(/[;,]/)[0].trim();
function collocOf(e, pos) {
  const z = e.hanzi, p = e.pinyin;
  if (pos === 'verb') return { zh: `想${z} / ${z}一下`, pinyin: `xiǎng ${p} / ${p} yíxià`, vi: `muốn ${firstSense(e.vi)} / ${firstSense(e.vi)} một chút` };
  if (pos === 'noun') { const m = inferMeasure(e, pos); const mw = m ? m.split(' ')[0] : '个'; const mp = m ? (m.match(/\(([^)]+)\)/)?.[1] || 'ge') : 'ge'; return { zh: `一个${z}`.replace('个', mw), pinyin: `yí ${mp} ${p}`, vi: `một ${firstSense(e.vi)}` }; }
  if (pos === 'adjective') return { zh: `很${z} / 更${z}`, pinyin: `hěn ${p} / gèng ${p}`, vi: `rất ${firstSense(e.vi)} / ${firstSense(e.vi)} hơn` };
  return { zh: `${z} + cụm liên quan`, pinyin: p, vi: `dùng “${z}” trong cụm của chủ đề` };
}

// ---------- sentence frames from real vocab (unique via the vocab item itself) ----------
function sentenceFor(v, i, level, topic) {
  const z = v.zh, p = v.pinyin, vi = firstSense(v.vi), en = firstSense(v.en), de = firstSense(v.de);
  const enVerb = en.replace(/^to /, '');
  const tail = level >= 5 ? { zh: '，这在今天的主题里很重要', p: ', zhè zài jīntiān de zhǔtí lǐ hěn zhòngyào', vi: ', điều này quan trọng trong chủ đề hôm nay', en: ', which matters in today’s topic', de: ', was im heutigen Thema wichtig ist' }
    : level >= 3 ? { zh: '，请再说一遍', p: ', qǐng zài shuō yí biàn', vi: ', xin nói lại một lần', en: ', please say it again', de: ', bitte sagen Sie es noch einmal' }
    : { zh: '', p: '', vi: '', en: '', de: '' };
  const F = {
    verb: [
      [`我想${z}。`, `Wǒ xiǎng ${p}.`, `Tôi muốn ${vi}.`, `I want to ${enVerb}.`, `Ich möchte ${de}.`],
      [`你会${z}吗？`, `Nǐ huì ${p} ma?`, `Bạn biết ${vi} không?`, `Can you ${enVerb}?`, `Kannst du ${de}?`],
      [`他每天都${z}。`, `Tā měitiān dōu ${p}.`, `Anh ấy ngày nào cũng ${vi}.`, `He does it every day: to ${enVerb}.`, `Er macht es jeden Tag: ${de}.`],
      [`我们一起${z}吧。`, `Wǒmen yìqǐ ${p} ba.`, `Chúng ta cùng ${vi} nhé.`, `Let us ${enVerb} together.`, `Lass uns zusammen ${de}.`],
      [`我昨天${z}了。`, `Wǒ zuótiān ${p} le.`, `Hôm qua tôi đã ${vi}.`, `Yesterday I did it: to ${enVerb}.`, `Gestern habe ich es gemacht: ${de}.`],
      [`请你先${z}，然后告诉我。`, `Qǐng nǐ xiān ${p}, ránhòu gàosu wǒ.`, `Bạn hãy ${vi} trước, rồi nói cho tôi biết.`, `Please ${enVerb} first, then tell me.`, `Bitte zuerst ${de}, dann sag mir Bescheid.`],
    ],
    noun: [
      [`这是${z}。`, `Zhè shì ${p}.`, `Đây là ${vi}.`, `This is: ${en}.`, `Das ist: ${de}.`],
      [`我需要${z}。`, `Wǒ xūyào ${p}.`, `Tôi cần ${vi}.`, `I need: ${en}.`, `Ich brauche: ${de}.`],
      [`${z}在哪里？`, `${p} zài nǎlǐ?`, `${vi} ở đâu?`, `Where is it: ${en}?`, `Wo ist es: ${de}?`],
      [`我喜欢这个${z}。`, `Wǒ xǐhuan zhège ${p}.`, `Tôi thích ${vi} này.`, `I like this: ${en}.`, `Ich mag das: ${de}.`],
      [`请给我${z}，谢谢。`, `Qǐng gěi wǒ ${p}, xièxie.`, `Cho tôi ${vi}, cảm ơn.`, `Please give me: ${en}, thank you.`, `Bitte geben Sie mir: ${de}, danke.`],
      [`我们今天谈谈${z}。`, `Wǒmen jīntiān tántan ${p}.`, `Hôm nay chúng ta bàn về ${vi}.`, `Today we talk about: ${en}.`, `Heute sprechen wir über: ${de}.`],
    ],
    adj: [
      [`今天很${z}。`, `Jīntiān hěn ${p}.`, `Hôm nay rất ${vi}.`, `Today it is very: ${en}.`, `Heute ist es sehr: ${de}.`],
      [`这个比那个更${z}。`, `Zhège bǐ nàge gèng ${p}.`, `Cái này ${vi} hơn cái kia.`, `This one is more: ${en}.`, `Dieses ist mehr: ${de}.`],
      [`我觉得这样很${z}。`, `Wǒ juéde zhèyàng hěn ${p}.`, `Tôi thấy như vậy rất ${vi}.`, `I think this is very: ${en}.`, `Ich finde das sehr: ${de}.`],
      [`不要太${z}，慢慢来。`, `Búyào tài ${p}, mànman lái.`, `Đừng quá ${vi}, cứ từ từ.`, `Do not be too: ${en}; take it slowly.`, `Nicht zu sehr: ${de}; langsam.`],
    ],
    other: [
      [`“${z}”这个词是什么意思？`, `“${p}” zhège cí shì shénme yìsi?`, `Từ “${z}” nghĩa là gì? (${vi})`, `What does the word “${z}” mean? (${en})`, `Was bedeutet das Wort „${z}“? (${de})`],
      [`我想学“${z}”这个词。`, `Wǒ xiǎng xué “${p}” zhège cí.`, `Tôi muốn học từ “${z}” (${vi}).`, `I want to learn the word “${z}” (${en}).`, `Ich möchte das Wort „${z}“ lernen (${de}).`],
      [`请用“${z}”说一句话。`, `Qǐng yòng “${p}” shuō yí jù huà.`, `Hãy dùng “${z}” (${vi}) nói một câu.`, `Please make a sentence with “${z}” (${en}).`, `Bitte bilde einen Satz mit „${z}“ (${de}).`],
      [`我记得“${z}”，它的意思是“${vi}”。`, `Wǒ jìde “${p}”, tā de yìsi shì “${vi}”.`, `Tôi nhớ “${z}”, nghĩa của nó là “${vi}”.`, `I remember “${z}”; it means “${en}”.`, `Ich erinnere mich an „${z}“; es bedeutet „${de}“.`],
    ],
  };
  const kind = v.pos === 'verb' ? 'verb' : v.pos === 'noun' ? 'noun' : v.pos === 'adjective' ? 'adj' : 'other';
  const f = F[kind][(i + level) % F[kind].length];
  const addTail = i % 3 === 2 && tail.zh;
  const zh = addTail ? f[0].replace(/。$/, '') + tail.zh + '。' : f[0];
  const py = addTail ? f[1].replace(/\.$/, '') + tail.p + '.' : f[1];
  return { zh, pinyin: py, vi: f[2] + (addTail ? tail.vi : ''), en: f[3] + (addTail ? tail.en : ''), de: f[4] + (addTail ? tail.de : ''), ttsText: zh, vocabId: v.id, topicZh: topic.titleZh };
}

// ---------- assignment: every HSK entry to exactly one topic ----------
function assignVocab(topics) {
  const pools = {
    1: readJson(join(DATA, 'hsk', 'hsk-1.json')), 2: readJson(join(DATA, 'hsk', 'hsk-2.json')),
    3: readJson(join(DATA, 'hsk', 'hsk-3.json')), 4: readJson(join(DATA, 'hsk', 'hsk-4.json')),
    5: readJson(join(DATA, 'hsk', 'hsk-5.json')), 6: readJson(join(DATA, 'hsk', 'hsk-6.json')),
    '7-9': readJson(join(DATA, 'hsk', 'hsk-7_9.json')),
  };
  const stats = { semantic: 0, filled: 0 };
  const groups = [
    ...[1, 2, 3, 4, 5, 6].map((lv) => ({ entries: pools[lv], topics: topics.filter((t) => t.level === lv) })),
    { entries: pools['7-9'], topics: topics.filter((t) => t.level >= 7) }, // source file is one 7–9 pool
  ];
  for (const g of groups) {
    const kw = g.topics.map(topicKeywords);
    const cap = Math.ceil(g.entries.length / g.topics.length) + 2;
    const scored = g.entries.map((e) => ({ e, scores: kw.map((k) => scoreEntry(e, k)) }));
    scored.sort((a, b) => Math.max(...b.scores) - Math.max(...a.scores));
    for (const t of g.topics) t._vocab = [];
    for (const { e, scores } of scored) {
      let best = -1, bestVal = -Infinity;
      g.topics.forEach((t, i) => {
        if (t._vocab.length >= cap) return;
        const val = scores[i] - (t._vocab.length / cap) * 4;
        if (val > bestVal) { bestVal = val; best = i; }
      });
      if (best < 0) best = g.topics.reduce((m, t, i) => (t._vocab.length < g.topics[m]._vocab.length ? i : m), 0);
      if (scores[best] > 0) stats.semantic++; else stats.filled++;
      g.topics[best]._vocab.push(e);
    }
  }
  return stats;
}

// ---------- per-topic content ----------
const LEVEL_SKILL = {
  1: ['nghe câu ngắn chậm', 'nói hỏi–đáp 3–5 lượt', 'đọc biển hiệu/tin nhắn ngắn', 'viết thông tin cá nhân'],
  2: ['nghe trao đổi quen thuộc', 'nói về sinh hoạt và kế hoạch', 'đọc thông báo/lịch trình', 'viết tin nhắn 40–80 chữ'],
  3: ['nghe hội thoại đời sống/công việc', 'kể việc đã xảy ra 2 phút', 'đọc email/thông báo 300–500 chữ', 'viết đoạn 100–150 chữ'],
  4: ['nghe một lượt ý chính và chi tiết', 'trình bày 3 phút, phản biện nhẹ', 'đọc 600–900 chữ', 'viết email/báo cáo 200–300 chữ'],
  5: ['nghe tin/phỏng vấn', 'thuyết trình 4–5 phút', 'đọc báo/truyện 1.000–1.500 chữ', 'viết 300–500 chữ có cấu trúc'],
  6: ['nghe giảng/tranh luận', 'bảo vệ quan điểm 5 phút', 'đọc 1.500–2.500 chữ', 'viết ứng dụng/nghị luận'],
  7: ['nghe giao tiếp chuyên môn', 'trình bày và đàm phán nơi làm việc', 'đọc tài liệu chuyên ngành', 'viết phân tích và dịch đoạn ngắn'],
  8: ['nghe tranh luận/nghiên cứu', 'thảo luận sâu, nhận hàm ý', 'đọc học thuật liên ngành', 'viết báo cáo/luận chứng dài'],
  9: ['nghe gần như mọi nói chuẩn và hàm ý', 'diễn thuyết/đàm phán phức tạp', 'đọc nguyên tác/báo cáo học thuật', 'viết có phong cách, dịch chuyên nghiệp'],
};
const rng = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

function buildTopic(t) {
  const vocab = t._vocab.map((e) => {
    const [pos, posSource] = inferPos(e);
    const v = { id: e.id, zh: e.hanzi, pinyin: e.pinyin, vi: e.vi, en: e.en, de: e.de, sourceLevel: e.level, measure: inferMeasure(e, pos), pos, posSource, ttsText: e.hanzi };
    v.colloc = collocOf(e, pos);
    const ex = sentenceFor(v, e.hanzi.length, t.level, t);
    v.example = { zh: ex.zh, pinyin: ex.pinyin, vi: ex.vi, en: ex.en, de: ex.de, ttsText: ex.zh };
    return v;
  });
  const pick = (i) => vocab[(i * 7 + t.order * 3) % vocab.length];
  const coreSentences = Array.from({ length: 10 }, (_, i) => {
    const s = sentenceFor(pick(i), i, t.level, t);
    return { id: `${t.id}-core-${i + 1}`, ...s };
  });
  const pool = GRAMMAR[t.level];
  const grammar = Array.from({ length: 3 }, (_, i) => {
    const g = pool[(t.order * 3 + i) % pool.length];
    const v = pick(i + 10);
    return {
      id: `${t.id}-grammar-${i + 1}`, pointId: `zh-hsk${t.level}-g${(t.order * 3 + i) % pool.length + 1}`,
      titleVi: g[0], pattern: { zh: g[1], pinyin: g[2] }, explainVi: g[3],
      example: { zh: g[4], pinyin: g[5], vi: g[6], en: g[7], de: g[8], ttsText: g[4] },
      commonErrorVi: g[9],
      applyTaskVi: `Áp dụng mẫu “${g[1]}” với từ “${v.zh}” (${v.pinyin} — ${firstSense(v.vi)}) của chủ đề, nói 3 câu và ghi âm shadowing.`,
      ttsText: g[4],
    };
  });
  const turnsTarget = t.level <= 2 ? 8 : t.level <= 4 ? 10 : t.level <= 6 ? 12 : 14;
  const dialogues = [0, 1].map((d) => {
    const turns = [];
    for (let i = 0; i < turnsTarget; i++) {
      const v = pick(d * 13 + i * 2 + 20);
      const s = sentenceFor(v, i + d, t.level, t);
      const opener = i === 0
        ? { zh: `你好，我们今天谈“${t.titleZh}”。`, pinyin: `Nǐ hǎo, wǒmen jīntiān tán “${t.pinyin}”.`, vi: `Xin chào, hôm nay chúng ta nói về “${t.titleVi}”.`, en: `Hello, today we talk about “${t.titleVi}”.`, de: `Hallo, heute sprechen wir über „${t.titleVi}“.` }
        : i === turnsTarget - 1
          ? { zh: '谢谢你，我们下次再见。', pinyin: 'Xièxie nǐ, wǒmen xià cì zàijiàn.', vi: 'Cảm ơn bạn, hẹn lần sau gặp lại.', en: 'Thank you, see you next time.', de: 'Danke, bis zum nächsten Mal.' }
          : null;
      const line = opener || s;
      turns.push({ speaker: i % 2 === 0 ? 'A' : 'B', zh: line.zh, pinyin: line.pinyin, vi: line.vi, en: line.en, de: line.de, ttsText: line.zh });
    }
    return {
      id: `${t.id}-dialogue-${d + 1}`,
      situationVi: d === 0 ? `Trao đổi trực tiếp về ${t.titleVi}` : `Hỏi–đáp và xử lý tình huống: ${t.titleVi}`,
      turns, hideRole: 'B', swapRoles: true,
      comprehension: [
        { qVi: `Hai người đang nói về chủ đề gì?`, aVi: t.titleVi },
        { qVi: `Nêu 3 từ khóa tiếng Trung nghe được trong hội thoại.`, aVi: [pick(d * 13 + 20), pick(d * 13 + 22), pick(d * 13 + 24)].map((v) => `${v.zh} (${v.pinyin})`).join(', ') },
      ],
    };
  });
  const readVocab = Array.from({ length: 6 }, (_, i) => pick(i + 30));
  const readSentences = readVocab.map((v, i) => sentenceFor(v, i + 4, t.level, t));
  const reading = {
    id: `${t.id}-reading-1`, titleZh: t.titleZh, titlePinyin: t.pinyin, titleVi: t.titleVi,
    zh: `今天我们学习“${t.titleZh}”。` + readSentences.map((s) => s.zh).join('') + '学习以后，请用自己的话说一说。',
    pinyin: `Jīntiān wǒmen xuéxí “${t.pinyin}”. ` + readSentences.map((s) => s.pinyin).join(' ') + ' Xuéxí yǐhòu, qǐng yòng zìjǐ de huà shuō yì shuō.',
    viSummary: `Bài đọc về ${t.titleVi}; từ khóa: ` + readVocab.map((v) => `${v.zh} (${v.pinyin}) = ${firstSense(v.vi)}`).join('; ') + '.',
    enSummary: `Reading about ${t.titleVi}; keywords: ` + readVocab.map((v) => `${v.zh} = ${firstSense(v.en)}`).join('; ') + '.',
    deSummary: `Lesetext über ${t.titleVi}; Schlüsselwörter: ` + readVocab.map((v) => `${v.zh} = ${firstSense(v.de)}`).join('; ') + '.',
    translationType: 'summary+keyword-gloss (not full translation)',
    ttsText: `今天我们学习“${t.titleZh}”。` + readSentences.map((s) => s.zh).join(''),
    questions: [
      { qVi: 'Bài đọc nói về chủ đề gì?', aVi: t.titleVi },
      { qVi: `Từ “${readVocab[0].zh}” (${readVocab[0].pinyin}) nghĩa là gì?`, aVi: readVocab[0].vi },
      { qVi: 'Sau khi đọc, người học được yêu cầu làm gì?', aVi: 'Dùng lời của mình nói lại nội dung.' },
    ],
  };
  const exercises = [];
  const types = ['meaning-mcq', 'pinyin-mcq', 'hanzi-mcq', 'listening-mcq', 'cloze', 'translation-mcq', 'collocation-mcq', 'pos-measure', 'sentence-order', 'dictation'];
  const rand = rng(t.globalOrder * 9973);
  for (let i = 0; i < 30; i++) {
    const type = types[i % types.length];
    const v = pick(i + 40);
    const others = [pick(i + 47), pick(i + 53), pick(i + 59)].filter((o) => o.id !== v.id);
    const opts = (arr) => { const a = [...arr]; for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(rand() * (k + 1));[a[k], a[j]] = [a[j], a[k]]; } return a; };
    const base = { id: `${t.id}-ex-${i + 1}`, type, vocabId: v.id, explainVi: `${v.zh} (${v.pinyin}) = ${v.vi}; EN: ${v.en}; DE: ${v.de}.` };
    if (type === 'meaning-mcq') Object.assign(base, { promptVi: `“${v.zh}” (${v.pinyin}) nghĩa là gì?`, promptZh: v.zh, pinyin: v.pinyin, options: opts([v.vi, ...others.map((o) => o.vi)]), answer: v.vi, ttsText: v.zh });
    else if (type === 'pinyin-mcq') Object.assign(base, { promptVi: `Pinyin đúng của “${v.zh}” là gì?`, promptZh: v.zh, options: opts([v.pinyin, ...others.map((o) => o.pinyin)]), answer: v.pinyin, ttsText: v.zh });
    else if (type === 'hanzi-mcq') Object.assign(base, { promptVi: `Chữ Hán nào đọc là “${v.pinyin}” và nghĩa là “${firstSense(v.vi)}”?`, pinyin: v.pinyin, options: opts([v.zh, ...others.map((o) => o.zh)]), answer: v.zh, ttsText: v.zh });
    else if (type === 'listening-mcq') Object.assign(base, { promptVi: 'Nghe audio mẫu rồi chọn nghĩa đúng.', ttsText: v.example.zh, options: opts([v.vi, ...others.map((o) => o.vi)]), answer: v.vi });
    else if (type === 'cloze') Object.assign(base, { promptVi: 'Điền từ còn thiếu vào câu.', promptZh: v.example.zh.replace(v.zh, '____'), pinyin: v.example.pinyin.replace(v.pinyin, '____'), options: opts([v.zh, ...others.map((o) => o.zh)]), answer: v.zh, ttsText: v.example.zh });
    else if (type === 'translation-mcq') Object.assign(base, { promptVi: `Dịch sang tiếng Trung: “${firstSense(v.vi)}”`, options: opts([`${v.zh} (${v.pinyin})`, ...others.map((o) => `${o.zh} (${o.pinyin})`)]), answer: `${v.zh} (${v.pinyin})`, ttsText: v.zh });
    else if (type === 'collocation-mcq') Object.assign(base, { promptVi: `Cụm đi kèm tự nhiên với “${v.zh}” là gì?`, promptZh: v.zh, pinyin: v.pinyin, options: opts([v.colloc.zh, ...others.map((o) => o.colloc.zh)]), answer: v.colloc.zh, ttsText: v.colloc.zh.replace(/ \+ .*/, '') });
    else if (type === 'pos-measure') Object.assign(base, { promptVi: `“${v.zh}” (${v.pinyin}) thuộc loại từ nào${v.measure ? ' và lượng từ đi kèm' : ''}?`, promptZh: v.zh, pinyin: v.pinyin, options: opts([v.pos + (v.measure ? ` — ${v.measure}` : ''), 'verb — 个 (ge)', 'adverb — 本 (běn)', 'particle — 杯 (bēi)'].filter((x, ix, a) => a.indexOf(x) === ix)), answer: v.pos + (v.measure ? ` — ${v.measure}` : ''), ttsText: v.zh });
    else if (type === 'sentence-order') { const toks = v.example.zh.replace(/。$/, '').split(''); Object.assign(base, { promptVi: 'Sắp xếp các chữ thành câu đúng (nghĩa: ' + v.example.vi + ')', tokens: opts(toks), answer: v.example.zh, pinyin: v.example.pinyin, ttsText: v.example.zh }); }
    else Object.assign(base, { promptVi: 'Nghe và viết lại chữ Hán (chính tả nghe).', ttsText: v.zh, answer: v.zh, pinyin: v.pinyin });
    exercises.push(base);
  }
  const charMap = new Map();
  for (const v of vocab) {
    const chars = [...v.zh].filter((c) => /[\u4e00-\u9fff]/.test(c));
    const syl = v.pinyin.split(/\s+/);
    chars.forEach((c, i) => { if (!charMap.has(c)) charMap.set(c, { zh: c, pinyin: syl.length === chars.length ? syl[i] : null, radical: null, strokes: null, inWord: v.zh, ttsText: c }); });
  }
  return {
    id: t.id, level: t.level, order: t.order, globalOrder: t.globalOrder, difficultyScore: t.difficultyScore,
    titleVi: t.titleVi, titleZh: t.titleZh, pinyin: t.pinyin, ttsText: t.titleZh,
    outcomes: [
      `Nghe: ${LEVEL_SKILL[t.level][0]} về ${t.titleVi.toLowerCase()}.`,
      `Nói: ${LEVEL_SKILL[t.level][1]}; dùng tối thiểu 10 câu lõi của chủ đề.`,
      `Đọc: ${LEVEL_SKILL[t.level][2]}; nhận mặt chữ Hán kèm pinyin của từ mới.`,
      `Viết: ${LEVEL_SKILL[t.level][3]} về ${t.titleVi.toLowerCase()}.`,
    ],
    videoIds: t.videos.map((v) => v.id), videos: t.videos,
    vocab, coreSentences, grammar, dialogues, reading: [reading],
    listening: { videoIds: t.videos.map((v) => v.id), taskVi: 'Xem video nhúng của chủ đề (lượt 1 không phụ đề, lượt 2 mở phụ đề + song song bốn tiếng), ghi 5 câu đào được (sentence mining).', ttsLines: coreSentences.slice(0, 5).map((s) => s.zh) },
    roleplay: [0, 1].map((r) => ({
      id: `${t.id}-roleplay-${r + 1}`,
      scenarioVi: r === 0 ? `Đóng vai trao đổi về ${t.titleVi} với đồng nghiệp` : `Xử lý tình huống phát sinh trong ${t.titleVi}`,
      openingZh: dialogues[r].turns[0].zh, openingPinyin: dialogues[r].turns[0].pinyin,
      branchesVi: ['Nếu đối phương hỏi lại: dùng câu lõi 1–3 và xin nói chậm lại (请说慢一点儿).', 'Nếu thiếu từ: mô tả bằng từ đã biết rồi hỏi “……用中文怎么说？”.', 'Kết thúc: tóm tắt 2 ý và hẹn bước tiếp theo.'],
      ttsText: dialogues[r].turns[0].zh,
    })),
    shadowing: coreSentences.slice(0, 5).map((s) => ({ zh: s.zh, pinyin: s.pinyin, vi: s.vi, ttsText: s.zh })),
    writing: { taskVi: `Viết về ${t.titleVi} (${LEVEL_SKILL[t.level][3]}), dùng ít nhất 8 từ của chủ đề và 2 mẫu ngữ pháp của bài.`, minChars: [30, 60, 120, 220, 350, 450, 500, 700, 900][t.level - 1], promptZh: t.titleZh, promptPinyin: t.pinyin },
    exercises,
    srs: {
      algorithm: 'FSRS', intervalsDays: [1, 3, 7, 14, 30, 60],
      cards: [
        ...vocab.map((v) => ({ id: `${v.id}-card`, refType: 'vocab', refId: v.id })),
        ...coreSentences.map((s) => ({ id: `${s.id}-card`, refType: 'coreSentence', refId: s.id })),
      ],
    },
    characters: [...charMap.values()],
  };
}

// ---------- main ----------
const topics = loadTopics();
const assignStats = assignVocab(topics);
const built = topics.map(buildTopic);
const byLevel = {};
for (const lv of LEVELS) {
  const ts = built.filter((x) => x.level === lv);
  byLevel[lv] = ts;
  writeFileSync(join(OUT, `hsk${lv}.json`), JSON.stringify({ lang: 'zh', level: lv, topics: ts }));
}
const count = (fn) => built.reduce((a, t) => a + fn(t), 0);
const totals = {
  topics: built.length,
  vocabEntries: count((t) => t.vocab.length),
  coreSentences: count((t) => t.coreSentences.length),
  dialogues: count((t) => t.dialogues.length),
  dialogueTurns: count((t) => t.dialogues.reduce((a, d) => a + d.turns.length, 0)),
  grammarSlots: count((t) => t.grammar.length),
  grammarUniquePoints: new Set(built.flatMap((t) => t.grammar.map((g) => g.pointId))).size,
  readings: count((t) => t.reading.length),
  exercises: count((t) => t.exercises.length),
  charactersUnique: new Set(built.flatMap((t) => t.characters.map((c) => c.zh))).size,
  charactersWithRadical: 0, charactersWithStrokes: 0,
  vocabWithMeasure: count((t) => t.vocab.filter((v) => v.measure).length),
  srsCards: count((t) => t.srs.cards.length),
};
const targets = { topics: 194, vocabEntries: 10898, coreSentences: 1940, dialogues: 388, grammarSlots: 582, readings: 194, exercises: 5820 };
const perLevel = {};
for (const lv of LEVELS) {
  const ts = byLevel[lv];
  perLevel[lv] = {
    topics: ts.length, vocabEntries: ts.reduce((a, t) => a + t.vocab.length, 0),
    coreSentences: ts.length * 10, dialogues: ts.length * 2, grammarSlots: ts.length * 3,
    readings: ts.length, exercises: ts.length * 30,
    targets: { topics: TOPIC_COUNT[lv], coreSentences: TOPIC_COUNT[lv] * 10, dialogues: TOPIC_COUNT[lv] * 2, grammarSlots: TOPIC_COUNT[lv] * 3, readings: TOPIC_COUNT[lv], exercises: TOPIC_COUNT[lv] * 30 },
  };
}
const manifest = {
  version: '1.0.0', lang: 'zh', generatedAt: new Date().toISOString(),
  sources: ['public/daniel-polyglot/data/hsk/*.json (10,898 entries, Elio-supplied New HSK PDFs)', 'public/daniel-polyglot/data/videos/zh-hsk*.json (194 topic slots)'],
  notes: [
    'HSK 7–9 source is one combined pool (5,562 entries); entries are assigned once across HSK7/8/9 topics by semantic match + balance, sourceLevel stays "7-9".',
    `Vocab assignment: ${assignStats.semantic} entries matched a topic keyword, ${assignStats.filled} filled by balance (no keyword hit).`,
    'Sentences/dialogues/readings/exercises are generated deterministically from real assigned vocab; pinyin concatenated from source pinyin; vi/en/de from source glosses.',
    'POS is heuristic (posSource per item); measure word only when a curated rule matches, otherwise null.',
    'Characters: radical/strokes are null — no licensed stroke/radical dataset in repo; counted as missing, not invented.',
    'No standalone pinyin lesson; every item has 汉字 + pinyin + ttsText + Vietnamese meaning.',
  ],
  targets, totals, perLevel,
  files: ['curriculum-map.json', ...LEVELS.map((lv) => `hsk${lv}.json`)],
};
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
writeFileSync(join(OUT, 'curriculum-map.json'), JSON.stringify({
  lang: 'zh', version: '1.0.0',
  topics: built.map((t) => ({
    id: t.id, level: t.level, order: t.order, globalOrder: t.globalOrder, difficultyScore: t.difficultyScore,
    titleVi: t.titleVi, titleZh: t.titleZh, pinyin: t.pinyin, outcomes: t.outcomes,
    videoIds: t.videoIds, readingId: t.reading[0].id,
    counts: { vocab: t.vocab.length, coreSentences: t.coreSentences.length, dialogues: t.dialogues.length, grammar: t.grammar.length, exercises: t.exercises.length, characters: t.characters.length },
  })),
}, null, 2));
console.log(JSON.stringify({ totals, assignStats, perLevel }, null, 2));
