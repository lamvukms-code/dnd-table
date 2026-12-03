/**
 * The DM's storytelling sound effects: a fixed set of short cues (a church bell, three knocks and a
 * pause, thunder, a mine caving in, the dead groaning…) the DM presses while narrating and the whole
 * table hears. Nothing to upload: each cue is synthesised in the browser, layered with the free
 * clips under /sounds when the server has them. Only the id travels over the socket.
 */

export type StoryCueGroup = 'bell' | 'dread' | 'world' | 'monster' | 'people';

export interface StoryCue {
  id: string;
  name: string;
  emoji: string;
  group: StoryCueGroup;
  /** What it sounds like, for the button's tooltip. */
  hint: string;
}

export const STORY_GROUPS: { id: StoryCueGroup; name: string }[] = [
  { id: 'bell', name: 'Chuông & tiếng gõ' },
  { id: 'dread', name: 'Rùng rợn' },
  { id: 'world', name: 'Thế giới' },
  { id: 'monster', name: 'Quái vật' },
  { id: 'people', name: 'Con người' },
];

export const STORY_CUES: StoryCue[] = [
  {
    id: 'bell-toll',
    name: 'Chuông giáo đường',
    emoji: '🔔',
    group: 'bell',
    hint: 'Ba tiếng chuông lớn, chậm và nặng, vọng xa',
  },
  {
    id: 'bell-small',
    name: 'Chuông nhỏ',
    emoji: '🛎️',
    group: 'bell',
    hint: 'Chuông nhỏ leng keng vài tiếng',
  },
  {
    id: 'knock-deep',
    name: 'Gõ dưới lòng đất',
    emoji: '⛏️',
    group: 'bell',
    hint: 'Ba tiếng gõ, nghỉ, ba tiếng gõ, nghe nghẹt như vọng lên từ dưới hầm',
  },
  {
    id: 'knock-door',
    name: 'Gõ cửa',
    emoji: '🚪',
    group: 'bell',
    hint: 'Ba tiếng gõ cửa gỗ rõ ràng',
  },
  {
    id: 'heartbeat',
    name: 'Nhịp tim',
    emoji: '💓',
    group: 'bell',
    hint: 'Nhịp tim dồn dập dần',
  },

  {
    id: 'stinger',
    name: 'Giật mình',
    emoji: '⚡',
    group: 'dread',
    hint: 'Một tiếng đập chói tai bất ngờ',
  },
  {
    id: 'drone',
    name: 'Bất an',
    emoji: '🌫️',
    group: 'dread',
    hint: 'Âm trầm rền rĩ dâng lên rồi lặn mất (khoảng 8 giây)',
  },
  {
    id: 'whisper',
    name: 'Thì thầm',
    emoji: '🗣️',
    group: 'dread',
    hint: 'Tiếng thì thào không rõ lời, chạy quanh hai tai',
  },
  {
    id: 'glass',
    name: 'Thủy tinh vỡ',
    emoji: '🥂',
    group: 'dread',
    hint: 'Kính vỡ vụn',
  },
  {
    id: 'scream',
    name: 'Tiếng thét xa',
    emoji: '😱',
    group: 'dread',
    hint: 'Một tiếng thét vọng lại từ xa',
  },

  {
    id: 'thunder',
    name: 'Sấm',
    emoji: '🌩️',
    group: 'world',
    hint: 'Tiếng sét rạch rồi sấm rền',
  },
  {
    id: 'cave-in',
    name: 'Sập hầm',
    emoji: '🪨',
    group: 'world',
    hint: 'Đất rung, đá đổ ầm ầm, sỏi lăn',
  },
  {
    id: 'gunshot',
    name: 'Phát súng',
    emoji: '🔫',
    group: 'world',
    hint: 'Một phát súng nổ và tiếng vọng',
  },
  {
    id: 'iron',
    name: 'Sắt nặng / cầu kéo',
    emoji: '⛓️',
    group: 'world',
    hint: 'Xích kéo và một tiếng sắt nặng đập xuống',
  },
  {
    id: 'door-slam',
    name: 'Cửa đóng sầm',
    emoji: '🚪',
    group: 'world',
    hint: 'Cửa gỗ đóng sầm',
  },
  {
    id: 'lock',
    name: 'Khóa lách cách',
    emoji: '🔒',
    group: 'world',
    hint: 'Ổ khóa lách cách',
  },
  {
    id: 'coins',
    name: 'Túi tiền',
    emoji: '🪙',
    group: 'world',
    hint: 'Đồng xu leng keng',
  },

  {
    id: 'roar',
    name: 'Gầm',
    emoji: '🐺',
    group: 'monster',
    hint: 'Tiếng gầm của quái',
  },
  {
    id: 'groan',
    name: 'Xác sống rên',
    emoji: '🧟',
    group: 'monster',
    hint: 'Tiếng rên khàn đục',
  },
  {
    id: 'horde',
    name: 'Bầy xác sống',
    emoji: '🧟‍♂️',
    group: 'monster',
    hint: 'Nhiều tiếng rên và bước chân lê lết kéo tới (khoảng 7 giây)',
  },
  {
    id: 'slime',
    name: 'Lép nhép',
    emoji: '🫧',
    group: 'monster',
    hint: 'Thứ gì nhầy nhụa trườn tới',
  },

  {
    id: 'prayer',
    name: 'Kinh chiều',
    emoji: '🙏',
    group: 'people',
    hint: 'Đám đông cầu kinh đồng thanh (khoảng 8 giây)',
  },
  {
    id: 'crowd',
    name: 'Đám đông xôn xao',
    emoji: '👥',
    group: 'people',
    hint: 'Tiếng người lao xao (khoảng 5 giây)',
  },
];

const IDS = new Set(STORY_CUES.map((c) => c.id));
export const isStoryCue = (id: unknown): id is string => typeof id === 'string' && IDS.has(id);
