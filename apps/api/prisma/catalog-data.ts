export interface CatalogSignSpec {
  id: string;
  gloss: string;
  meaning_vi: string;
  topic: string;
  instructions_vi: string;
  aliases: string[];
  v1VideoFile?: string;
}

export interface CatalogLessonSpec {
  id: string;
  packId: string;
  title: string;
  glosses: string[];
}

export const CATALOG_REVIEWER_ID = "ab100000-0000-4000-8000-000000000004";
export const CATALOG_EDITOR_ID = "ab100000-0000-4000-8000-000000000003";

// Deterministic UUID prefix ac000000-... avoids colliding with Pilot signs ab000000-...
const signId = (n: number) => `ac000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const lessonId = (n: number) => `ad000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const packId = (n: number) => `ae000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const PILOT_VIDEO_FILES: ReadonlyMap<string, string> = new Map([
  ["drink", "drink.mp4"],
  ["eat", "eat.mp4"],
]);

const WORDS_SPEC: readonly Omit<CatalogSignSpec, "id">[] = [
  // Greetings (7)
  { gloss: "hello", meaning_vi: "xin chào", topic: "greetings", instructions_vi: "Mở bàn tay đặt gần trán, vẫy nhẹ ra ngoài giống động tác chào.", aliases: ["xin chao", "chao", "hello"], v1VideoFile: "hello.mp4" },
  { gloss: "goodbye", meaning_vi: "tạm biệt", topic: "greetings", instructions_vi: "Mở bàn tay, gập các ngón xuống rồi mở ra như vẫy tay chào tạm biệt.", aliases: ["tam biet", "chao tam biet", "goodbye", "bye"], v1VideoFile: "goodbye.mp4" },
  { gloss: "please", meaning_vi: "làm ơn / vui lòng", topic: "greetings", instructions_vi: "Đặt lòng bàn tay mở phẳng lên ngực, xoay tròn nhẹ nhàng.", aliases: ["lam on", "vui long", "xin vui long", "please"], v1VideoFile: "please.mp4" },
  { gloss: "thankyou", meaning_vi: "cảm ơn", topic: "greetings", instructions_vi: "Chạm đầu ngón tay vào cằm rồi đưa bàn tay thẳng về phía trước.", aliases: ["cam on", "thank you", "thanks"], v1VideoFile: "thankyou.mp4" },
  { gloss: "sorry", meaning_vi: "xin lỗi", topic: "greetings", instructions_vi: "Nắm bàn tay thành nắm đấm (chữ A), đặt lên ngực và xoay tròn.", aliases: ["xin loi", "sorry"], v1VideoFile: "sorry.mp4" },
  { gloss: "yes", meaning_vi: "có / đồng ý", topic: "greetings", instructions_vi: "Nắm tay (chữ S) gật lên xuống nhẹ như cái gật đầu.", aliases: ["co", "dong y", "vang", "yes"], v1VideoFile: "yes.mp4" },
  { gloss: "no", meaning_vi: "không", topic: "greetings", instructions_vi: "Chụm ngón trỏ và ngón giữa chạm nhanh vào ngón cái.", aliases: ["khong", "khong co", "no"], v1VideoFile: "no.mp4" },
  // Basics (5)
  { gloss: "help", meaning_vi: "giúp đỡ", topic: "basics", instructions_vi: "Một bàn tay nắm giơ ngón cái đặt lên lòng bàn tay kia rồi cùng nâng lên.", aliases: ["giup do", "giup", "ho tro", "help"], v1VideoFile: "help.mp4" },
  { gloss: "want", meaning_vi: "muốn", topic: "basics", instructions_vi: "Hai bàn tay hơi cong như móng vuốt, kéo từ ngoài vào phía thân mình.", aliases: ["muon", "mong muon", "want"], v1VideoFile: "want.mp4" },
  { gloss: "need", meaning_vi: "cần", topic: "basics", instructions_vi: "Ngón trỏ cong hình móc (chữ X), gập cổ tay xuống dứt khoát hai lần.", aliases: ["can", "can thiet", "need"], v1VideoFile: "need.mp4" },
  { gloss: "understand", meaning_vi: "hiểu", topic: "basics", instructions_vi: "Nắm tay đặt gần thái dương rồi bật ngón trỏ thẳng lên.", aliases: ["hieu", "da hieu", "understand"], v1VideoFile: "understand.mp4" },
  { gloss: "like", meaning_vi: "thích", topic: "basics", instructions_vi: "Chạm ngón cái và ngón giữa ở giữa ngực rồi kéo ra khép nhẹ lại.", aliases: ["thich", "yeu thich", "like"], v1VideoFile: "like.mp4" },
  // Daily (6) — drink/eat reuse Pilot signs, add remaining 4 + 2 studio helpers
  { gloss: "sleep", meaning_vi: "ngủ", topic: "daily", instructions_vi: "Mở bàn tay trước mặt rồi kéo xuống đồng thời khép các ngón lại.", aliases: ["ngu", "di ngu", "sleep"], v1VideoFile: "sleep.mp4" },
  { gloss: "work", meaning_vi: "làm việc", topic: "daily", instructions_vi: "Nắm hai tay (chữ S), gõ cổ tay phải lên cổ tay trái hai lần.", aliases: ["lam viec", "cong viec", "work"], v1VideoFile: "work.mp4" },
  { gloss: "school", meaning_vi: "trường học", topic: "daily", instructions_vi: "Hai lòng bàn tay mở phẳng, vỗ nhẹ vào nhau hai lần.", aliases: ["truong hoc", "di hoc", "school"], v1VideoFile: "school.mp4" },
  { gloss: "home", meaning_vi: "nhà", topic: "daily", instructions_vi: "Chụm các đầu ngón tay chạm vào khóe miệng rồi di chuyển sang gò má.", aliases: ["nha", "ve nha", "gia dinh", "home"], v1VideoFile: "home.mp4" },
  { gloss: "morning", meaning_vi: "buổi sáng", topic: "daily", instructions_vi: "Khuỷu tay không thuận đỡ dưới, bàn tay thuận mở dần đưa lên như mặt trời mọc.", aliases: ["buoi sang", "sang", "morning"] },
  { gloss: "tomorrow", meaning_vi: "ngày mai", topic: "daily", instructions_vi: "Nắm tay chữ A đặt ngón cái gần má rồi xoay đưa về phía trước.", aliases: ["ngay mai", "mai", "tomorrow"] },
  // Family (4)
  { gloss: "mother", meaning_vi: "mẹ", topic: "family", instructions_vi: "Xòe 5 ngón tay, chạm đầu ngón cái nhẹ vào cằm.", aliases: ["me", "ma", "mother", "mom"], v1VideoFile: "mother.mp4" },
  { gloss: "father", meaning_vi: "bố / cha", topic: "family", instructions_vi: "Xòe 5 ngón tay, chạm đầu ngón cái nhẹ vào giữa trán.", aliases: ["bo", "cha", "ba", "father", "dad"], v1VideoFile: "father.mp4" },
  { gloss: "baby", meaning_vi: "em bé", topic: "family", instructions_vi: "Đan hai cẳng tay vào nhau và đung đưa nhẹ như bế em bé.", aliases: ["em be", "tre nho", "baby"], v1VideoFile: "baby.mp4" },
  { gloss: "friend", meaning_vi: "bạn bè", topic: "family", instructions_vi: "Móc hai ngón trỏ vào nhau rồi đảo chiều móc lại lần nữa.", aliases: ["ban be", "ban", "friend"], v1VideoFile: "friend.mp4" },
  // Numbers & Colors (8)
  { gloss: "one", meaning_vi: "số một (1)", topic: "numbers", instructions_vi: "Giơ thẳng ngón trỏ hướng lên, các ngón còn lại nắm lại.", aliases: ["so mot", "mot", "1", "one"], v1VideoFile: "one.mp4" },
  { gloss: "two", meaning_vi: "số hai (2)", topic: "numbers", instructions_vi: "Giơ thẳng ngón trỏ và ngón giữa tạo chữ V.", aliases: ["so hai", "hai", "2", "two"], v1VideoFile: "two.mp4" },
  { gloss: "three", meaning_vi: "số ba (3)", topic: "numbers", instructions_vi: "Giơ ngón cái, ngón trỏ và ngón giữa.", aliases: ["so ba", "ba", "3", "three"], v1VideoFile: "three.mp4" },
  { gloss: "five", meaning_vi: "số năm (5)", topic: "numbers", instructions_vi: "Mở rộng cả 5 ngón tay hướng về trước.", aliases: ["so nam", "nam", "5", "five"], v1VideoFile: "five.mp4" },
  { gloss: "ten", meaning_vi: "số mười (10)", topic: "numbers", instructions_vi: "Giơ ngón cái hướng lên trên, lắc nhẹ cổ tay sang hai bên.", aliases: ["so muoi", "muoi", "10", "ten"], v1VideoFile: "ten.mp4" },
  { gloss: "blue", meaning_vi: "màu xanh dương", topic: "colors", instructions_vi: "Tạo dáng bàn tay chữ B và lắc nhẹ cổ tay.", aliases: ["xanh duong", "mau xanh duong", "blue"], v1VideoFile: "blue.mp4" },
  { gloss: "red", meaning_vi: "màu đỏ", topic: "colors", instructions_vi: "Vuốt nhẹ đầu ngón trỏ từ môi dưới đi xuống.", aliases: ["mau do", "do", "red"], v1VideoFile: "red.mp4" },
  { gloss: "green", meaning_vi: "màu xanh lá", topic: "colors", instructions_vi: "Tạo dáng bàn tay chữ G và xoay nhẹ cổ tay.", aliases: ["xanh la", "mau xanh la", "green"], v1VideoFile: "green.mp4" },
];

const V1_ALPHABET_VIDEOS = new Set(
  ["a", "b", "d", "e", "f", "g", "h", "i", "j", "k", "m", "n", "o", "p", "q", "r", "s", "t", "u", "v", "w"],
);

const ALPHABET_DESC_VI: Record<string, string> = {
  a: "Nắm 4 ngón tay, ngón cái áp sát bên cạnh ngón trỏ.",
  b: "Giơ 4 ngón khép kín thẳng lên, ngón cái gập ngang lòng bàn tay.",
  c: "Cong cả bàn tay và ngón cái tạo thành hình chữ C.",
  d: "Giơ thẳng ngón trỏ, 3 ngón còn lại chạm ngón cái thành vòng tròn chữ D.",
  e: "Co các ngón tay chạm vào đầu ngón cái gập ngang phía dưới.",
  f: "Chạm đầu ngón trỏ và ngón cái thành vòng tròn (như OK), 3 ngón còn lại giơ thẳng.",
  g: "Hướng ngón trỏ và ngón cái song song sang ngang.",
  h: "Giơ thẳng ngón trỏ và ngón giữa khép sát nhau hướng sang ngang.",
  i: "Giơ thẳng ngón út lên trên, các ngón còn lại nắm lại.",
  j: "Giơ ngón út như chữ I rồi vẽ nét móc chữ J trong không trung.",
  k: "Giơ ngón trỏ và ngón giữa hình chữ V, đặt ngón cái vào giữa hai ngón.",
  l: "Giơ ngón trỏ thẳng lên và ngón cái sang ngang tạo hình chữ L.",
  m: "Đặt 3 ngón (trỏ, giữa, áp út) gập trùm lên ngón cái.",
  n: "Đặt 2 ngón (trỏ, giữa) gập trùm lên ngón cái.",
  o: "Chụm tròn tất cả đầu ngón tay chạm ngón cái tạo hình chữ O.",
  p: "Giống dáng tay chữ K nhưng hướng mũi ngón tay chúi xuống dưới.",
  q: "Giống dáng tay chữ G nhưng hướng ngón trỏ và cái chúi xuống dưới.",
  r: "Giơ thẳng ngón trỏ và ngón giữa vắt chéo lên nhau.",
  s: "Nắm chặt tay, đặt ngón cái vắt ngang phía trước các ngón khác.",
  t: "Nắm tay, luồn đầu ngón cái vào khe giữa ngón trỏ và ngón giữa.",
  u: "Giơ thẳng ngón trỏ và ngón giữa khép sát nhau hướng lên trên.",
  v: "Giơ thẳng ngón trỏ và ngón giữa tách chữ V.",
  w: "Giơ thẳng 3 ngón (trỏ, giữa, áp út) tách nhẹ tạo hình chữ W.",
  x: "Gập cong ngón trỏ hình lưỡi câu, các ngón khác nắm lại.",
  y: "Mở rộng ngón cái và ngón út sang hai bên, 3 ngón giữa gập vào.",
  z: "Giơ ngón trỏ vẽ đường zic-zac chữ Z trong không trung.",
};

const ALPHABET_SPEC: readonly Omit<CatalogSignSpec, "id">[] = "abcdefghijklmnopqrstuvwxyz"
  .split("")
  .map(letter => ({
    gloss: letter,
    meaning_vi: `Chữ cái ${letter.toUpperCase()}`,
    topic: "alphabet",
    instructions_vi: ALPHABET_DESC_VI[letter] ?? `Ký hiệu bảng chữ cái ASL ${letter.toUpperCase()}.`,
    aliases: [`chu ${letter}`, `chu cai ${letter}`, letter, `asl_${letter}`],
    v1VideoFile: V1_ALPHABET_VIDEOS.has(letter) ? `asl_${letter}.mp4` : undefined,
  }));

export const CATALOG_EXTRA_SIGNS: readonly CatalogSignSpec[] = [...WORDS_SPEC, ...ALPHABET_SPEC].map(
  (spec, idx) => ({ id: signId(idx + 1), ...spec }),
);

export const CATALOG_LESSONS: readonly CatalogLessonSpec[] = [
  {
    id: lessonId(1),
    packId: packId(1),
    title: "Bài 1: Chào hỏi & Phép lịch sự",
    glosses: ["hello", "goodbye", "please", "thankyou", "sorry", "yes", "no"],
  },
  {
    id: lessonId(2),
    packId: packId(2),
    title: "Bài 2: Giao tiếp cơ bản",
    glosses: ["help", "want", "need", "understand", "like"],
  },
  {
    id: lessonId(3),
    packId: packId(3),
    title: "Bài 3: Sinh hoạt hằng ngày",
    glosses: ["eat", "drink", "sleep", "work", "school", "home", "morning", "tomorrow"],
  },
  {
    id: lessonId(4),
    packId: packId(4),
    title: "Bài 4: Gia đình & Bạn bè",
    glosses: ["mother", "father", "baby", "friend"],
  },
  {
    id: lessonId(5),
    packId: packId(5),
    title: "Bài 5: Số đếm & Màu sắc",
    glosses: ["one", "two", "three", "five", "ten", "blue", "red", "green"],
  },
  {
    id: lessonId(6),
    packId: packId(6),
    title: "Bài 6: Bảng chữ cái ASL (A–M)",
    glosses: "abcdefghijklm".split(""),
  },
  {
    id: lessonId(7),
    packId: packId(7),
    title: "Bài 7: Bảng chữ cái ASL (N–Z)",
    glosses: "nopqrstuvwxyz".split(""),
  },
];

