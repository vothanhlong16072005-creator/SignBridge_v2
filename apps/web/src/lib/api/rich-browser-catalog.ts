import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { PILOT_LESSON_ID, PILOT_PACK_ID, pilotSigns } from "@signbridge/api-sdk/mock";

const DEFAULT_MODEL_VERSION = "wave0-pilot";

type SignDetail = z.infer<typeof contracts.signDetail>;
type Lesson = z.infer<typeof contracts.lesson>;
type LessonDetail = z.infer<typeof contracts.lessonDetail>;
type Asset = z.infer<typeof contracts.asset>;

const signUuid = (n: number) => `ac000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const lessonUuid = (n: number) => `ad000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const packUuid = (n: number) => `ae000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const mediaUuid = (n: number) => `af000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const SIGNS_WITH_REAL_VIDEO = new Set([
  "drink",
  "eat",
  "hello",
  "goodbye",
  "please",
  "thankyou",
  "sorry",
  "yes",
  "no",
  "help",
  "want",
  "need",
  "understand",
  "like",
  "sleep",
  "work",
  "school",
  "home",
  "mother",
  "father",
  "baby",
  "friend",
  "one",
  "two",
  "three",
  "five",
  "ten",
  "blue",
  "red",
  "green",
  "a",
  "b",
  "d",
  "e",
  "f",
  "g",
  "h",
  "i",
  "j",
  "k",
  "m",
  "n",
  "o",
  "p",
  "q",
  "r",
  "s",
  "t",
  "u",
  "v",
  "w",
]);

/**
 * Verified YouTube ASL embed fallbacks for the 15 signs that did not have
 * local extracted .mp4 clips, guaranteeing 66/66 signs have playable demos.
 */
export const YOUTUBE_EMBED_BY_GLOSS: Readonly<Record<string, string>> = {
  apple: "https://www.youtube.com/embed/9BAh6tlKzMw?rel=0",
  water: "https://www.youtube.com/embed/sLX4QwSrewc?rel=0",
  milk: "https://www.youtube.com/embed/pFjyEg7Vnn0?rel=0",
  book: "https://www.youtube.com/embed/Ufssf7MdY20?rel=0",
  morning: "https://www.youtube.com/embed/iH8N44QMh7c?rel=0",
  tomorrow: "https://www.youtube.com/embed/6gFOZMDptIk?rel=0",
  bird: "https://www.youtube.com/embed/Bibgy-yjgYE?rel=0",
  cat: "https://www.youtube.com/embed/ZdzQgr2X-N0?rel=0",
  dog: "https://www.youtube.com/embed/IbpJtH_QssM?rel=0",
  fish: "https://www.youtube.com/embed/3xKLhk4NgCs?rel=0",
  c: "https://www.youtube.com/embed/sHyG7iz3ork?start=92&rel=0",
  l: "https://www.youtube.com/embed/sHyG7iz3ork?start=252&rel=0",
  x: "https://www.youtube.com/embed/sHyG7iz3ork?start=467&rel=0",
  y: "https://www.youtube.com/embed/sHyG7iz3ork?start=489&rel=0",
  z: "https://www.youtube.com/embed/sHyG7iz3ork?start=499&rel=0",
};

export const ENGLISH_INSTRUCTIONS_BY_GLOSS: Readonly<Record<string, string>> = {
  apple: "Bend your index finger into a knuckle near your cheek and twist forward twice.",
  bird: "Tap your index finger and thumb together at the side of your mouth like a bird beak.",
  book: "Press flat palms together, then open them outward like opening a book.",
  cat: "Pinch your thumb and index finger near your cheek and stroke outward like whiskers.",
  dog: "Pat your thigh lightly and snap your fingers as if calling a dog.",
  drink: "Curve your hand in a C-shape like holding a cup and tilt it toward your mouth.",
  eat: "Bring flat bunched fingertips to your lips twice.",
  fish: "Hold your flat hand vertically and wiggle forward side-to-side like a swimming fish.",
  milk: "Open and squeeze a loose fist twice as if milking.",
  water: "Make a 'W' handshape (three middle fingers up) and tap your chin twice.",
  hello: "Place an open flat hand near your forehead and salute outward smoothly.",
  goodbye: "Hold an open palm up and fold your fingers down repeatedly in a friendly wave.",
  please: "Place a flat palm against your chest and rub in a gentle clockwise circle.",
  thankyou: "Touch your fingertips to your chin and move your hand forward toward the listener.",
  sorry: "Form an 'A' fist on the center of your chest and rub in a small circle.",
  yes: "Form an 'S' fist and nod it up and down at the wrist like nodding your head.",
  no: "Extend your index and middle fingers and snap them shut against your thumb.",
  help: "Place a thumbs-up fist on top of your open non-dominant palm and lift both upward.",
  want: "Hold both hands palm-up with curved fingers and pull smoothly toward your body.",
  need: "Bend your index finger into an 'X' hook and flex your wrist downward twice.",
  understand: "Hold a fist near your forehead and flick your index finger straight up.",
  like: "Touch your chest with thumb and middle finger, pull outward while pinching closed.",
  sleep: "Spread fingers in front of your forehead and draw down while closing into a relaxed bunch.",
  work: "Form two 'S' fists and tap the bottom of your dominant wrist twice against the other.",
  school: "Hold flat palms facing each other and clap twice cleanly.",
  home: "Touch bunched fingertips to your lips, then move back to touch your upper cheek.",
  morning: "Rest dominant arm vertically at the crook of your other elbow and lift upward like sunrise.",
  tomorrow: "Form an 'A' fist with thumb resting near your cheek and arc the thumb forward.",
  mother: "Spread all five fingers wide and tap your thumb gently against your chin twice.",
  father: "Spread all five fingers wide and tap your thumb gently against your forehead twice.",
  baby: "Cradle both forearms together across your chest and rock gently side to side.",
  friend: "Hook both index fingers together, then flip and hook them in the opposite direction.",
  one: "Extend your index finger straight upward with the palm facing inward or outward.",
  two: "Extend your index and middle fingers upward in a clear V-shape.",
  three: "Extend your thumb, index finger, and middle finger upward together.",
  five: "Extend all five fingers open with palm facing gently outward.",
  ten: "Extend your thumb upward in an 'A' handshape and wiggle side to side.",
  blue: "Form a 'B' handshape (four fingers together, thumb tucked) and twist twice at the wrist.",
  red: "Brush your index fingertip downward across your lower lip twice.",
  green: "Form a 'G' handshape (index and thumb horizontal) and twist twice at the wrist.",
};

export function getSignInstruction(
  gloss: string,
  locale: "en" | "vi",
  fallbackVi: string,
): string {
  if (locale === "en") {
    const key = gloss.toLowerCase();
    if (ENGLISH_INSTRUCTIONS_BY_GLOSS[key]) {
      return ENGLISH_INSTRUCTIONS_BY_GLOSS[key]!;
    }
    if (key.length === 1 && /[a-z]/.test(key)) {
      return `Form the clear ASL fingerspelling handshape for letter '${key.toUpperCase()}' at chest height.`;
    }
  }
  return fallbackVi;
}

function buildVideoAsset(
  signId: string,
  gloss: string,
  localVideoFile: string | null,
  assetIndex: number,
): Asset[] {
  if (localVideoFile) {
    const url = `/videos/${localVideoFile}`;
    return [
      {
        id: mediaUuid(assetIndex),
        sign_id: signId,
        kind: "video",
        variant_label: "WLASL Native Demo",
        is_primary: true,
        object_key: url,
        url,
        source: "WLASL v0.3 / SignBridge Curated",
        rights_scope: "educational_demo",
        revoked_at: null,
        revoke_reason: null,
        revision: 1,
      },
    ];
  }

  const ytUrl = YOUTUBE_EMBED_BY_GLOSS[gloss.toLowerCase()];
  if (ytUrl) {
    return [
      {
        id: mediaUuid(assetIndex),
        sign_id: signId,
        kind: "video",
        variant_label: "YouTube ASL Demo",
        is_primary: true,
        object_key: ytUrl,
        url: ytUrl,
        source: "Verified ASL Educational Embed",
        rights_scope: "youtube_embed",
        revoked_at: null,
        revoke_reason: null,
        revision: 1,
      },
    ];
  }

  return [];
}

const PILOT_OVERRIDES: Record<string, { instructions_vi: string; synonyms: string[] }> = {
  drink: {
    instructions_vi: "Khum bàn tay như đang cầm cốc nước và nghiêng nhẹ về phía miệng.",
    synonyms: ["uong", "nuoc uong", "drink"],
  },
  eat: {
    instructions_vi: "Chụm các đầu ngón tay lại và chạm nhẹ nhiều lần hướng về miệng.",
    synonyms: ["an", "do an", "eat"],
  },
  water: {
    instructions_vi: "Tạo dáng chữ W bằng 3 ngón tay (trỏ, giữa, áp út) và chạm nhẹ vào cằm.",
    synonyms: ["nuoc", "nuoc uong", "water"],
  },
  book: {
    instructions_vi: "Úp hai lòng bàn tay vào nhau rồi mở ra hai bên như đang mở một cuốn sách.",
    synonyms: ["sach", "quyen sach", "book"],
  },
  apple: {
    instructions_vi: "Gập ngón trỏ (khớp đốt ngón) đặt bên má và xoay nhẹ cổ tay.",
    synonyms: ["tao", "qua tao", "apple"],
  },
  bird: {
    instructions_vi: "Chụm ngón trỏ và ngón cái bên khóe miệng mở đóng nhẹ như mỏ chim.",
    synonyms: ["chim", "con chim", "bird"],
  },
  cat: {
    instructions_vi: "Dùng ngón cái và ngón trỏ vuốt ngang từ khóe miệng ra phía má như ria mèo.",
    synonyms: ["meo", "con meo", "cat"],
  },
  dog: {
    instructions_vi: "Vỗ nhẹ vào đùi rồi búng ngón tay lên như gọi chú chó.",
    synonyms: ["cho", "con cho", "dog"],
  },
  fish: {
    instructions_vi: "Duỗi thẳng bàn tay theo chiều dọc rồi lượn cổ tay sang hai bên như cá bơi.",
    synonyms: ["ca", "con ca", "fish"],
  },
  milk: {
    instructions_vi: "Nắm và mở bàn tay nhịp nhàng giống động tác vắt sữa.",
    synonyms: ["sua", "milk"],
  },
};

const WORDS_SPEC = [
  { gloss: "hello", meaning_vi: "xin chào", topic: "greetings", instructions_vi: "Mở bàn tay đặt gần trán, vẫy nhẹ ra ngoài giống động tác chào.", synonyms: ["xin chao", "chao", "hello"], video: "hello.mp4" },
  { gloss: "goodbye", meaning_vi: "tạm biệt", topic: "greetings", instructions_vi: "Mở bàn tay, gập các ngón xuống rồi mở ra như vẫy tay chào tạm biệt.", synonyms: ["tam biet", "chao tam biet", "goodbye", "bye"], video: "goodbye.mp4" },
  { gloss: "please", meaning_vi: "làm ơn / vui lòng", topic: "greetings", instructions_vi: "Đặt lòng bàn tay mở phẳng lên ngực, xoay tròn nhẹ nhàng.", synonyms: ["lam on", "vui long", "xin vui long", "please"], video: "please.mp4" },
  { gloss: "thankyou", meaning_vi: "cảm ơn", topic: "greetings", instructions_vi: "Chạm đầu ngón tay vào cằm rồi đưa bàn tay thẳng về phía trước.", synonyms: ["cam on", "thank you", "thanks"], video: "thankyou.mp4" },
  { gloss: "sorry", meaning_vi: "xin lỗi", topic: "greetings", instructions_vi: "Nắm bàn tay thành nắm đấm (chữ A), đặt lên ngực và xoay tròn.", synonyms: ["xin loi", "sorry"], video: "sorry.mp4" },
  { gloss: "yes", meaning_vi: "có / đồng ý", topic: "greetings", instructions_vi: "Nắm tay (chữ S) gật lên xuống nhẹ như cái gật đầu.", synonyms: ["co", "dong y", "vang", "yes"], video: "yes.mp4" },
  { gloss: "no", meaning_vi: "không", topic: "greetings", instructions_vi: "Chụm ngón trỏ và ngón giữa chạm nhanh vào ngón cái.", synonyms: ["khong", "khong co", "no"], video: "no.mp4" },
  { gloss: "help", meaning_vi: "giúp đỡ", topic: "basics", instructions_vi: "Một bàn tay nắm giơ ngón cái đặt lên lòng bàn tay kia rồi cùng nâng lên.", synonyms: ["giup do", "giup", "ho tro", "help"], video: "help.mp4" },
  { gloss: "want", meaning_vi: "muốn", topic: "basics", instructions_vi: "Hai bàn tay hơi cong như móng vuốt, kéo từ ngoài vào phía thân mình.", synonyms: ["muon", "mong muon", "want"], video: "want.mp4" },
  { gloss: "need", meaning_vi: "cần", topic: "basics", instructions_vi: "Ngón trỏ cong hình móc (chữ X), gập cổ tay xuống dứt khoát hai lần.", synonyms: ["can", "can thiet", "need"], video: "need.mp4" },
  { gloss: "understand", meaning_vi: "hiểu", topic: "basics", instructions_vi: "Nắm tay đặt gần thái dương rồi bật ngón trỏ thẳng lên.", synonyms: ["hieu", "da hieu", "understand"], video: "understand.mp4" },
  { gloss: "like", meaning_vi: "thích", topic: "basics", instructions_vi: "Chạm ngón cái và ngón giữa ở giữa ngực rồi kéo ra khép nhẹ lại.", synonyms: ["thich", "yeu thich", "like"], video: "like.mp4" },
  { gloss: "sleep", meaning_vi: "ngủ", topic: "daily", instructions_vi: "Mở bàn tay trước mặt rồi kéo xuống đồng thời khép các ngón lại.", synonyms: ["ngu", "di ngu", "sleep"], video: "sleep.mp4" },
  { gloss: "work", meaning_vi: "làm việc", topic: "daily", instructions_vi: "Nắm hai tay (chữ S), gõ cổ tay phải lên cổ tay trái hai lần.", synonyms: ["lam viec", "cong viec", "work"], video: "work.mp4" },
  { gloss: "school", meaning_vi: "trường học", topic: "daily", instructions_vi: "Hai lòng bàn tay mở phẳng, vỗ nhẹ vào nhau hai lần.", synonyms: ["truong hoc", "di hoc", "school"], video: "school.mp4" },
  { gloss: "home", meaning_vi: "nhà", topic: "daily", instructions_vi: "Chụm các đầu ngón tay chạm vào khóe miệng rồi di chuyển sang gò má.", synonyms: ["nha", "ve nha", "gia dinh", "home"], video: "home.mp4" },
  { gloss: "morning", meaning_vi: "buổi sáng", topic: "daily", instructions_vi: "Khuỷu tay không thuận đỡ dưới, bàn tay thuận mở dần đưa lên như mặt trời mọc.", synonyms: ["buoi sang", "sang", "morning"] },
  { gloss: "tomorrow", meaning_vi: "ngày mai", topic: "daily", instructions_vi: "Nắm tay chữ A đặt ngón cái gần má rồi xoay đưa về phía trước.", synonyms: ["ngay mai", "mai", "tomorrow"] },
  { gloss: "mother", meaning_vi: "mẹ", topic: "family", instructions_vi: "Xòe 5 ngón tay, chạm đầu ngón cái nhẹ vào cằm.", synonyms: ["me", "ma", "mother", "mom"], video: "mother.mp4" },
  { gloss: "father", meaning_vi: "bố / cha", topic: "family", instructions_vi: "Xòe 5 ngón tay, chạm đầu ngón cái nhẹ vào giữa trán.", synonyms: ["bo", "cha", "ba", "father", "dad"], video: "father.mp4" },
  { gloss: "baby", meaning_vi: "em bé", topic: "family", instructions_vi: "Đan hai cẳng tay vào nhau và đung đưa nhẹ như bế em bé.", synonyms: ["em be", "tre nho", "baby"], video: "baby.mp4" },
  { gloss: "friend", meaning_vi: "bạn bè", topic: "family", instructions_vi: "Móc hai ngón trỏ vào nhau rồi đảo chiều móc lại lần nữa.", synonyms: ["ban be", "ban", "friend"], video: "friend.mp4" },
  { gloss: "one", meaning_vi: "số một (1)", topic: "numbers", instructions_vi: "Giơ thẳng ngón trỏ hướng lên, các ngón còn lại nắm lại.", synonyms: ["so mot", "mot", "1", "one"], video: "one.mp4" },
  { gloss: "two", meaning_vi: "số hai (2)", topic: "numbers", instructions_vi: "Giơ thẳng ngón trỏ và ngón giữa tạo chữ V.", synonyms: ["so hai", "hai", "2", "two"], video: "two.mp4" },
  { gloss: "three", meaning_vi: "số ba (3)", topic: "numbers", instructions_vi: "Giơ ngón cái, ngón trỏ và ngón giữa.", synonyms: ["so ba", "ba", "3", "three"], video: "three.mp4" },
  { gloss: "five", meaning_vi: "số năm (5)", topic: "numbers", instructions_vi: "Mở rộng cả 5 ngón tay hướng về trước.", synonyms: ["so nam", "nam", "5", "five"], video: "five.mp4" },
  { gloss: "ten", meaning_vi: "số mười (10)", topic: "numbers", instructions_vi: "Giơ ngón cái hướng lên trên, lắc nhẹ cổ tay sang hai bên.", synonyms: ["so muoi", "muoi", "10", "ten"], video: "ten.mp4" },
  { gloss: "blue", meaning_vi: "màu xanh dương", topic: "colors", instructions_vi: "Tạo dáng bàn tay chữ B và lắc nhẹ cổ tay.", synonyms: ["xanh duong", "mau xanh duong", "blue"], video: "blue.mp4" },
  { gloss: "red", meaning_vi: "màu đỏ", topic: "colors", instructions_vi: "Vuốt nhẹ đầu ngón trỏ từ môi dưới đi xuống.", synonyms: ["mau do", "do", "red"], video: "red.mp4" },
  { gloss: "green", meaning_vi: "màu xanh lá", topic: "colors", instructions_vi: "Tạo dáng bàn tay chữ G và xoay nhẹ cổ tay.", synonyms: ["xanh la", "mau xanh la", "green"], video: "green.mp4" },
] as const;

const V1_ALPHABET_VIDEOS = new Set([
  "a", "b", "d", "e", "f", "g", "h", "i", "j", "k",
  "m", "n", "o", "p", "q", "r", "s", "t", "u", "v", "w",
]);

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

let nextAssetCounter = 1;

const upgradedPilotSigns: SignDetail[] = pilotSigns.map((sign) => {
  const override = PILOT_OVERRIDES[sign.gloss];
  const videoFile = SIGNS_WITH_REAL_VIDEO.has(sign.gloss) ? `${sign.gloss}.mp4` : null;
  const media = buildVideoAsset(sign.id, sign.gloss, videoFile, nextAssetCounter++);
  return {
    ...sign,
    synonyms: override?.synonyms,
    instructions_vi: override?.instructions_vi ?? sign.instructions_vi,
    media,
    variants: media.length > 0 ? [{ variant_label: media[0]!.variant_label, media_ids: [media[0]!.id] }] : [],
  };
});

const extraWordSigns: SignDetail[] = WORDS_SPEC.map((spec, idx) => {
  const id = signUuid(idx + 1);
  const videoFile = "video" in spec && spec.video ? spec.video : null;
  const media = buildVideoAsset(id, spec.gloss, videoFile, nextAssetCounter++);
  return {
    id,
    gloss: spec.gloss,
    meaning_vi: spec.meaning_vi,
    topic: spec.topic,
    poster_url: null,
    practice_available: true,
    synonyms: [...spec.synonyms],
    content_revision: 1,
    instructions_vi: spec.instructions_vi,
    media,
    variants: media.length > 0 ? [{ variant_label: media[0]!.variant_label, media_ids: [media[0]!.id] }] : [],
  };
});

const alphabetSigns: SignDetail[] = "abcdefghijklmnopqrstuvwxyz".split("").map((letter, idx) => {
  const id = signUuid(WORDS_SPEC.length + idx + 1);
  const videoFile = V1_ALPHABET_VIDEOS.has(letter) ? `asl_${letter}.mp4` : null;
  const media = buildVideoAsset(id, letter, videoFile, nextAssetCounter++);
  return {
    id,
    gloss: letter,
    meaning_vi: `Letter ${letter.toUpperCase()}`,
    topic: "alphabet",
    poster_url: null,
    practice_available: true,
    synonyms: [`chu ${letter}`, `letter ${letter}`, letter, `asl_${letter}`],
    content_revision: 1,
    instructions_vi:
      ALPHABET_DESC_VI[letter] ?? `Ký hiệu bảng chữ cái ASL ${letter.toUpperCase()}.`,
    media,
    variants: media.length > 0 ? [{ variant_label: media[0]!.variant_label, media_ids: [media[0]!.id] }] : [],
  };
});

export const RICH_CATALOG_SIGNS: readonly SignDetail[] = [
  ...upgradedPilotSigns,
  ...extraWordSigns,
  ...alphabetSigns,
];

export const RICH_SIGN_BY_ID: ReadonlyMap<string, SignDetail> = new Map(
  RICH_CATALOG_SIGNS.map((s) => [s.id, s]),
);

export const RICH_SIGN_BY_GLOSS: ReadonlyMap<string, SignDetail> = new Map(
  RICH_CATALOG_SIGNS.map((s) => [s.gloss.toLowerCase(), s]),
);

const LESSON_SPECS: ReadonlyArray<{
  id: string;
  packId: string;
  title: string;
  glosses: string[];
}> = [
  {
    id: lessonUuid(1),
    packId: packUuid(1),
    title: "Lesson 1: Greetings & Politeness",
    glosses: ["hello", "goodbye", "please", "thankyou", "sorry", "yes", "no"],
  },
  {
    id: lessonUuid(2),
    packId: packUuid(2),
    title: "Lesson 2: Everyday Essentials",
    glosses: ["help", "want", "need", "understand", "like"],
  },
  {
    id: lessonUuid(3),
    packId: packUuid(3),
    title: "Lesson 3: Daily Routine",
    glosses: ["eat", "drink", "sleep", "work", "school", "home", "morning", "tomorrow"],
  },
  {
    id: lessonUuid(4),
    packId: packUuid(4),
    title: "Lesson 4: Family & Friends",
    glosses: ["mother", "father", "baby", "friend"],
  },
  {
    id: lessonUuid(5),
    packId: packUuid(5),
    title: "Lesson 5: Numbers & Colors",
    glosses: ["one", "two", "three", "five", "ten", "blue", "red", "green"],
  },
  {
    id: lessonUuid(6),
    packId: packUuid(6),
    title: "Lesson 6: ASL Alphabet (A–M)",
    glosses: "abcdefghijklm".split(""),
  },
  {
    id: lessonUuid(7),
    packId: packUuid(7),
    title: "Lesson 7: ASL Alphabet (N–Z)",
    glosses: "nopqrstuvwxyz".split(""),
  },
  {
    id: PILOT_LESSON_ID,
    packId: PILOT_PACK_ID,
    title: "Lesson 8: Food & Animals Starter",
    glosses: ["drink", "eat", "water", "apple", "milk", "bird", "cat", "dog", "fish", "book"],
  },
];

export const RICH_CATALOG_LESSONS: readonly Lesson[] = LESSON_SPECS.map((spec) => ({
  lesson_id: spec.id,
  title: spec.title,
  revision: 1,
  pack_id: spec.packId,
}));

export const RICH_LESSON_DETAIL_BY_ID: ReadonlyMap<string, LessonDetail> = new Map(
  LESSON_SPECS.map((spec) => {
    const steps = spec.glosses
      .map((gloss, position) => {
        const sign = RICH_SIGN_BY_GLOSS.get(gloss);
        if (!sign) return null;
        return {
          position,
          sign_id: sign.id,
          kind: "watch" as const,
          media: sign.media,
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);

    return [
      spec.id,
      {
        lesson_id: spec.id,
        title: spec.title,
        revision: 1,
        pack_id: spec.packId,
        steps,
        minimum_model_version: DEFAULT_MODEL_VERSION,
      },
    ];
  }),
);

export const DEFAULT_BROWSER_DUE_GLOSSES = [
  { gloss: "hello", skill: "receptive" as const },
  { gloss: "thankyou", skill: "expressive" as const },
  { gloss: "please", skill: "receptive" as const },
  { gloss: "friend", skill: "expressive" as const },
  { gloss: "drink", skill: "receptive" as const },
  { gloss: "school", skill: "expressive" as const },
];

export interface LocalLearnerAccount {
  id: string;
  displayName: string;
  email: string;
  avatarColor: string;
  role: "learner" | "editor" | "reviewer" | "admin";
  level: "beginner" | "intermediate" | "advanced";
  dailyGoalXp: number;
  preferredTopics: string[];
  updatedAt: string;
}

const ACCOUNTS_STORAGE_KEY = "signbridge_local_accounts_v1";
const ACTIVE_ACCOUNT_STORAGE_KEY = "signbridge_active_local_account_v1";
const FIREBASE_USER_STORAGE_KEY = "signbridge_firebase_user_v1";

const DEFAULT_LOCAL_ACCOUNT: LocalLearnerAccount = {
  id: "1d51725d-915a-4b1f-9449-28151a680b01",
  displayName: "Demo learner",
  email: "learner@signbridge.local",
  avatarColor: "#0369A1",
  role: "learner",
  level: "beginner",
  dailyGoalXp: 30,
  preferredTopics: ["greetings", "daily"],
  updatedAt: "2026-12-10T00:00:00.000Z",
};

export interface ActiveFirebaseUserSnapshot {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export function setActiveFirebaseUser(user: ActiveFirebaseUserSnapshot | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!user) {
      window.localStorage.removeItem(FIREBASE_USER_STORAGE_KEY);
    } else {
      window.localStorage.setItem(FIREBASE_USER_STORAGE_KEY, JSON.stringify(user));
    }
  } catch {
    // ignore storage errors
  }
}

export function getActiveFirebaseUser(): ActiveFirebaseUserSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(FIREBASE_USER_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ActiveFirebaseUserSnapshot;
  } catch {
    return null;
  }
}

export function listLocalAccounts(): LocalLearnerAccount[] {
  if (typeof window === "undefined") return [DEFAULT_LOCAL_ACCOUNT];
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) return [DEFAULT_LOCAL_ACCOUNT];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [DEFAULT_LOCAL_ACCOUNT];
    }
    return parsed as LocalLearnerAccount[];
  } catch {
    return [DEFAULT_LOCAL_ACCOUNT];
  }
}

export function getActiveLocalAccount(): LocalLearnerAccount {
  const accounts = listLocalAccounts();
  if (typeof window === "undefined") return accounts[0] ?? DEFAULT_LOCAL_ACCOUNT;
  try {
    const activeId = window.localStorage.getItem(ACTIVE_ACCOUNT_STORAGE_KEY);
    const match = accounts.find((a) => a.id === activeId);
    return match ?? accounts[0] ?? DEFAULT_LOCAL_ACCOUNT;
  } catch {
    return accounts[0] ?? DEFAULT_LOCAL_ACCOUNT;
  }
}

export function saveLocalAccount(updated: LocalLearnerAccount): LocalLearnerAccount[] {
  const accounts = listLocalAccounts();
  const idx = accounts.findIndex((a) => a.id === updated.id);
  const next =
    idx >= 0
      ? accounts.map((a, i) => (i === idx ? updated : a))
      : [...accounts, updated];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(next));
      window.localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, updated.id);
    } catch {
      // ignore storage quota failures
    }
  }
  return next;
}

export function setActiveLocalAccountId(id: string): LocalLearnerAccount {
  const accounts = listLocalAccounts();
  const found = accounts.find((a) => a.id === id) ?? accounts[0] ?? DEFAULT_LOCAL_ACCOUNT;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, found.id);
    } catch {
      // ignore
    }
  }
  return found;
}
