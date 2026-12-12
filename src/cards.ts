// The 78 cards of the Rider–Waite–Smith deck.
// Images: https://github.com/metabismuth/tarot-json (public-domain RWS scans).
// Vietnamese names and keywords are written for this app; they ground both the
// offline reading and the prompt sent to Claude.

export type Suit = "cups" | "swords" | "wands" | "pentacles";

export interface Card {
  id: string; // image basename, e.g. "m00", "c11"
  en: string;
  vi: string;
  arcana: "major" | "minor";
  suit: Suit | null;
  number: number;
  up: string; // upright keywords
  rev: string; // reversed keywords
}

const MAJORS: [string, string, string, string][] = [
  ["The Fool", "Chàng Khờ", "khởi đầu mới, tự do, niềm tin hồn nhiên, bước nhảy vào điều chưa biết", "liều lĩnh thiếu suy xét, chần chừ trước ngưỡng cửa, ngây thơ bị lợi dụng"],
  ["The Magician", "Nhà Ảo Thuật", "ý chí, sự tập trung, biến ý tưởng thành hiện thực, đủ đầy công cụ", "tài năng bỏ phí, thao túng, lời nói không đi cùng hành động"],
  ["The High Priestess", "Nữ Tư Tế", "trực giác, điều ẩn giấu, tĩnh lặng, tri thức bên trong", "phớt lờ trực giác, bí mật gây ngột ngạt, xa rời nội tâm"],
  ["The Empress", "Nữ Hoàng", "nuôi dưỡng, sung túc, sáng tạo, thân thể và thiên nhiên", "kiệt sức vì chăm người khác, sáng tạo tắc nghẽn, phụ thuộc"],
  ["The Emperor", "Hoàng Đế", "cấu trúc, quyền chủ động, kỷ luật, sự bảo vệ vững vàng", "kiểm soát cứng nhắc, độc đoán, thiếu nền nếp"],
  ["The Hierophant", "Giáo Hoàng", "truyền thống, người thầy, giá trị chung, học hỏi bài bản", "phá khuôn mẫu, giáo điều, tự tìm con đường riêng"],
  ["The Lovers", "Đôi Tình Nhân", "kết nối sâu, lựa chọn từ trái tim, sự hoà hợp giá trị", "lệch pha, lựa chọn nửa vời, mâu thuẫn giữa muốn và nên"],
  ["The Chariot", "Cỗ Xe", "quyết tâm, làm chủ hướng đi, chiến thắng nhờ kỷ luật", "mất phương hướng, cố ép, các lực kéo ngược nhau"],
  ["Strength", "Sức Mạnh", "can đảm dịu dàng, kiên nhẫn, thuần phục bản năng bằng lòng trắc ẩn", "tự nghi ngờ, nóng nảy, sức lực cạn dần"],
  ["The Hermit", "Ẩn Sĩ", "lùi lại để soi rọi, cô tịch có chủ đích, ngọn đèn bên trong", "cô lập, trốn tránh, lạc trong suy nghĩ của chính mình"],
  ["Wheel of Fortune", "Bánh Xe Số Phận", "chu kỳ xoay chuyển, bước ngoặt, thời cơ đến", "cưỡng lại thay đổi, vận chưa thuận, lặp lại vòng cũ"],
  ["Justice", "Công Lý", "sự thật, nhân quả, quyết định công bằng, trách nhiệm", "thiên lệch, né tránh trách nhiệm, tự phán xét quá nặng"],
  ["The Hanged Man", "Người Treo Ngược", "tạm dừng, buông bỏ, nhìn từ góc khác, chờ đúng lúc", "trì hoãn vô ích, hy sinh không cần thiết, mắc kẹt"],
  ["Death", "Cái Chết", "kết thúc để tái sinh, chuyển hoá, khép lại một chương", "níu giữ điều đã hết, sợ thay đổi, chuyển hoá chậm"],
  ["Temperance", "Tiết Độ", "cân bằng, pha trộn hài hoà, kiên nhẫn, chữa lành", "thái quá, mất nhịp, vội vàng muốn có kết quả"],
  ["The Devil", "Ác Quỷ", "ràng buộc, cám dỗ, mặt tối cần nhìn thẳng, lệ thuộc", "tháo xiềng, nhận ra mình tự do hơn mình tưởng, cai bỏ"],
  ["The Tower", "Toà Tháp", "sụp đổ bất ngờ, sự thật vỡ ra, giải phóng khỏi nền móng giả", "né được cú sốc, thay đổi âm ỉ từ bên trong, sợ đổ vỡ"],
  ["The Star", "Ngôi Sao", "hy vọng, chữa lành, niềm tin trong trẻo, cảm hứng", "nản lòng, mất kết nối với niềm tin, cần tự đổ đầy lại"],
  ["The Moon", "Mặt Trăng", "mơ hồ, giấc mơ, nỗi sợ vô hình, đi theo trực giác trong đêm", "sương mù tan dần, sự thật lộ ra, thoát khỏi ảo tưởng"],
  ["The Sun", "Mặt Trời", "niềm vui, sức sống, rõ ràng, thành công giản dị", "niềm vui bị che mờ, lạc quan quá mức, đứa trẻ bên trong cần chú ý"],
  ["Judgement", "Phán Xét", "tiếng gọi thức tỉnh, nhìn lại, tha thứ, sống lại một phần mình", "tự trách, phớt lờ tiếng gọi, ngại bước sang trang"],
  ["The World", "Thế Giới", "hoàn tất, trọn vẹn, hội nhập, một vòng tròn khép lại", "còn dang dở, thiếu một mảnh cuối, ngại kết thúc"],
];

const SUITS: { key: Suit; code: string; en: string; vi: string }[] = [
  { key: "cups", code: "c", en: "Cups", vi: "Cốc" },
  { key: "swords", code: "s", en: "Swords", vi: "Kiếm" },
  { key: "wands", code: "w", en: "Wands", vi: "Gậy" },
  { key: "pentacles", code: "p", en: "Pentacles", vi: "Tiền" },
];

const RANKS: [string, string][] = [
  ["Ace", "Át"], ["Two", "Hai"], ["Three", "Ba"], ["Four", "Bốn"], ["Five", "Năm"],
  ["Six", "Sáu"], ["Seven", "Bảy"], ["Eight", "Tám"], ["Nine", "Chín"], ["Ten", "Mười"],
  ["Page", "Tiểu Đồng"], ["Knight", "Kỵ Sĩ"], ["Queen", "Nữ Hoàng"], ["King", "Vua"],
];

const MINORS: Record<Suit, [string, string][]> = {
  cups: [
    ["tình cảm mới, trái tim rộng mở, dòng cảm xúc tuôn tràn", "cảm xúc bị kìm nén, trống rỗng, yêu thương chưa tới được mình"],
    ["gắn kết, đồng điệu, mối quan hệ có đi có lại", "lệch nhịp, mất cân bằng cho–nhận, hiểu lầm"],
    ["bạn bè, ăn mừng, cộng đồng nâng đỡ", "vui quá đà, bị đứng ngoài, chuyện ngồi lê"],
    ["thờ ơ, chán chường, bỏ lỡ điều đang được trao", "tỉnh ra, đón nhận cơ hội mới, hết ủ rũ"],
    ["mất mát, tiếc nuối, chỉ nhìn vào điều đã đổ", "chấp nhận, quay lại với những gì còn, tha thứ"],
    ["hoài niệm, tuổi thơ, sự tử tế giản đơn", "mắc kẹt trong quá khứ, cần lớn lên, rời tổ"],
    ["nhiều lựa chọn, mơ mộng, ảo ảnh hấp dẫn", "nhìn rõ điều mình thật sự muốn, chọn một, tỉnh mộng"],
    ["rời bỏ điều không còn nuôi dưỡng, đi tìm ý nghĩa sâu hơn", "lưỡng lự đi hay ở, sợ buông, quay lại"],
    ["mãn nguyện, ước mong thành, tận hưởng", "hài lòng hời hợt, tham thêm, điều ước chưa đúng tâm"],
    ["hạnh phúc trọn vẹn, gia đình, bình an được sẻ chia", "bất hoà trong nhà, hình mẫu hạnh phúc gây áp lực"],
    ["tin nhắn dịu dàng, tò mò cảm xúc, trực giác trẻ thơ", "nhạy cảm quá mức, chưa chín chắn trong tình cảm"],
    ["lời mời lãng mạn, đi theo trái tim, lý tưởng đẹp", "thất thường, hứa suông, mộng nhiều hơn làm"],
    ["thấu cảm, chăm sóc, trực giác sâu và yên", "ôm cảm xúc của người khác, quên chăm chính mình"],
    ["bình tĩnh giữa sóng, bao dung, làm chủ cảm xúc", "kìm nén, lạnh lùng, cảm xúc điều khiển ngầm"],
  ],
  swords: [
    ["sự thật sáng rõ, ý tưởng đột phá, quyết đoán", "rối trí, lời nói gây tổn thương, thiếu rõ ràng"],
    ["thế giằng co, né tránh quyết định, bịt mắt cho yên", "gỡ băng mắt, thông tin lộ ra, phải chọn"],
    ["đau lòng, lời nói như dao, nỗi buồn cần được gọi tên", "vết thương lành dần, buông nỗi đau cũ, tha thứ"],
    ["nghỉ ngơi, hồi phục, tĩnh tâm trước chặng mới", "kiệt sức vì không chịu nghỉ, trở lại sau quãng lặng"],
    ["thắng mà mất, xung đột, cái tôi", "làm hoà, buông hơn thua, hối tiếc sau tranh cãi"],
    ["rời vùng sóng gió, chuyển tiếp, hành trình sang bờ yên hơn", "mang theo hành lý cũ, khó rời đi, chuyển tiếp trắc trở"],
    ["chiến thuật, làm một mình, điều chưa nói hết", "bị lộ, lương tâm lên tiếng, thôi vòng vo"],
    ["tự trói mình trong suy nghĩ, bế tắc tưởng tượng", "tự gỡ trói, thấy lối ra, đòi lại quyền chọn"],
    ["lo âu, mất ngủ, nỗi sợ phóng đại trong đêm", "bình minh đến, chia sẻ nỗi lo, bớt tự dằn vặt"],
    ["chạm đáy, kết thúc đau đớn, không thể tệ hơn", "gượng dậy, hồi sinh, vết thương cuối khép lại"],
    ["tò mò, quan sát sắc bén, ý tưởng mới mẻ", "nói trước nghĩ sau, soi mói, nhiều lời ít việc"],
    ["hành động nhanh, thẳng thắn, lao tới mục tiêu", "hấp tấp, hung hăng, thiếu kế hoạch"],
    ["minh mẫn, ranh giới rõ, trung thực không màu mè", "lạnh lùng, cay nghiệt, phán xét từ nỗi đau cũ"],
    ["trí tuệ, công tâm, tư duy mạch lạc", "áp đặt, lý trí lấn át lòng người, lạm quyền"],
  ],
  wands: [
    ["tia lửa cảm hứng, khởi sự, năng lượng dâng trào", "lửa chưa bén, trì hoãn, thiếu hướng"],
    ["lập kế hoạch, tầm nhìn xa, đứng trước lựa chọn lớn", "sợ rời vùng quen, kế hoạch dang dở"],
    ["mở rộng, chờ thuyền về, viễn cảnh thành hình", "chậm trễ, tầm nhìn hẹp, kết quả chưa như mong"],
    ["ăn mừng, mái ấm, cột mốc đáng nhớ", "bất ổn nơi mình thuộc về, niềm vui chưa trọn"],
    ["cạnh tranh, va chạm ý kiến, thử sức", "tránh xung đột, mâu thuẫn ngầm, tìm được tiếng nói chung"],
    ["được công nhận, chiến thắng, tự tin trước đám đông", "thiếu ghi nhận, kiêu ngạo, sợ ánh nhìn người khác"],
    ["giữ vững lập trường, bảo vệ điều mình tin", "đuối sức phòng thủ, nhượng bộ, quá tải"],
    ["tốc độ, tin tức dồn dập, mọi thứ vào guồng", "trì trệ, lệch hướng, vội quá hoá hỏng"],
    ["bền bỉ, cảnh giác, gần đích dù mỏi", "kiệt quệ, đa nghi, muốn bỏ cuộc phút chót"],
    ["gánh nặng, ôm quá nhiều việc, trách nhiệm đè vai", "đặt gánh xuống, uỷ thác, học cách nói không"],
    ["háo hức khám phá, tin vui, tinh thần phiêu lưu", "cả thèm chóng chán, ý tưởng không đi tới đâu"],
    ["đam mê, xông pha, thay đổi chóng vánh", "bốc đồng, nóng vội, năng lượng tản mát"],
    ["tự tin, ấm áp, sức hút, quyết tâm rực sáng", "ghen tị, đòi hỏi, tự tin lung lay"],
    ["tầm nhìn, dẫn dắt, dám chịu trách nhiệm", "độc đoán, kỳ vọng quá cao, hấp tấp"],
  ],
  pentacles: [
    ["cơ hội vật chất, hạt giống thịnh vượng, khởi đầu vững", "cơ hội tuột tay, tính toán thiếu thực tế"],
    ["tung hứng, linh hoạt, cân bằng nhiều đầu việc", "quá tải, mất thăng bằng, tiền bạc rối"],
    ["hợp tác, tay nghề, được ghi nhận qua công việc", "lệch vai trong nhóm, làm ẩu, thiếu ghi nhận"],
    ["giữ chặt, an toàn, kiểm soát tài sản", "buông bớt nỗi sợ thiếu, hào phóng hơn hoặc tiêu hoang"],
    ["thiếu thốn, bị bỏ ngoài lạnh, cần sự giúp đỡ", "hồi phục, tìm thấy cánh cửa đang sáng đèn"],
    ["cho và nhận, rộng rãi, công bằng trong sẻ chia", "cho kèm điều kiện, nợ nần, mất cân bằng quyền lực"],
    ["kiên nhẫn, chờ mùa gặt, đánh giá lại công sức", "sốt ruột, đầu tư chưa sinh lợi, bỏ ngang"],
    ["miệt mài rèn nghề, chăm chút từng chi tiết", "cầu toàn, làm cho xong, chán việc lặp lại"],
    ["tự chủ, thành quả tự tay làm nên, tận hưởng thanh nhàn", "phụ thuộc vật chất, làm quá sức, cô đơn trong đủ đầy"],
    ["di sản, gia đình sung túc, nền tảng bền lâu", "mâu thuẫn tiền bạc gia đình, nền móng lung lay"],
    ["ham học, mục tiêu thực tế, cơ hội mới nảy mầm", "thiếu tập trung, học mãi chưa làm, bỏ lỡ"],
    ["chăm chỉ, đáng tin, tiến chậm mà chắc", "ì trệ, cứng nhắc, làm việc như cái máy"],
    ["chăm lo thiết thực, ấm cúng, quản lý khéo", "bỏ bê bản thân, bận rộn quên sống, lo xa"],
    ["thành đạt, vững chãi, hào phóng, biết giữ của", "tham công tiếc việc, đo mọi thứ bằng tiền"],
  ],
};

export const CARDS: Card[] = [
  ...MAJORS.map(([en, vi, up, rev], i): Card => ({
    id: `m${String(i).padStart(2, "0")}`,
    en, vi, up, rev, arcana: "major", suit: null, number: i,
  })),
  ...SUITS.flatMap((s) =>
    RANKS.map(([ren, rvi], i): Card => ({
      id: `${s.code}${String(i + 1).padStart(2, "0")}`,
      en: `${ren} of ${s.en}`,
      vi: `${rvi} ${s.vi}`,
      up: MINORS[s.key][i][0],
      rev: MINORS[s.key][i][1],
      arcana: "minor",
      suit: s.key,
      number: i + 1,
    })),
  ),
];

export const SUIT_THEME: Record<Suit, { vi: string; theme: string }> = {
  cups: { vi: "Cốc", theme: "cảm xúc và các mối quan hệ" },
  swords: { vi: "Kiếm", theme: "suy nghĩ, lời nói và những quyết định" },
  wands: { vi: "Gậy", theme: "đam mê, hành động và sức sáng tạo" },
  pentacles: { vi: "Tiền", theme: "công việc, thân thể và đời sống vật chất" },
};

export const cardImage = (c: Card) => `${import.meta.env.BASE_URL}cards/${c.id}.webp`;

export interface Spread {
  id: string;
  name: string;
  blurb: string;
  // Grid coordinates in card units; (0,0) is the centre of the table.
  positions: { label: string; hint: string; gx: number; gy: number }[];
}

export const SPREADS: Spread[] = [
  {
    id: "one",
    name: "Một lá",
    blurb: "Thông điệp cho lúc này",
    positions: [{ label: "Thông điệp", hint: "điều bạn cần nghe ngay lúc này", gx: 0, gy: 0 }],
  },
  {
    id: "three",
    name: "Ba lá",
    blurb: "Quá khứ · Hiện tại · Tương lai",
    positions: [
      { label: "Quá khứ", hint: "điều đã dẫn bạn tới đây", gx: -1, gy: 0 },
      { label: "Hiện tại", hint: "nơi bạn đang đứng", gx: 0, gy: 0 },
      { label: "Tương lai", hint: "hướng mọi thứ đang nghiêng về", gx: 1, gy: 0 },
    ],
  },
  {
    id: "five",
    name: "Năm lá",
    blurb: "Thập tự soi đường",
    positions: [
      { label: "Hiện tại", hint: "trung tâm của vấn đề", gx: 0, gy: 0 },
      { label: "Trở ngại", hint: "điều đang cản bước", gx: -1, gy: 0 },
      { label: "Lời khuyên", hint: "cách nên tiếp cận", gx: 1, gy: 0 },
      { label: "Gốc rễ", hint: "điều nằm bên dưới", gx: 0, gy: 1 },
      { label: "Tiềm năng", hint: "điều có thể nở ra", gx: 0, gy: -1 },
    ],
  },
];

export interface Drawn {
  card: Card;
  reversed: boolean;
  position: Spread["positions"][number];
}
