import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  IconCamera,
  IconCampfire,
  IconCompass,
  IconCrescent,
  IconDmScreen,
  IconHood,
  IconHorde,
  IconPawns,
  IconHourglass,
  IconLevelUp,
  IconMap,
  IconOpenBook,
  IconScales,
  IconScroll,
  IconSkull,
  IconSpiral,
  IconSword,
  IconTome,
} from './components/Icons.js';
import { askRename, useStore } from './store.js';
import { getSfxVolume, playForRollLogEntry, setSfxVolume } from './sound.js';
import { JoinScreen } from './components/JoinScreen.js';
import { BattleMap } from './components/BattleMap.js';
import { DiceWindow } from './components/DiceWindow.js';
import { HudBottom } from './components/HudBottom.js';
import { ContextMenuHost } from './contextMenu.js';
import { TokenArtHost } from './components/TokenArtPicker.js';
import { MoonChip } from './components/MoonChip.js';
import { LightChip } from './components/LightChip.js';
import { SheetDock, withSpeciesRest, withSubclassRest } from './components/SheetDock.js';
import { HEIRLOOMS, NPC_CATALOG } from './campaignData.js';
import { DmPromptBanner, ReactPromptBanner } from './components/DmPromptBanner.js';
import { OaPromptBanner } from './components/OaPromptBanner.js';
import { PickPromptBanner } from './components/PickPromptBanner.js';
import { TopMenu, type TopMenuItem } from './components/TopMenu.js';
import { PartyBar } from './components/PartyBar.js';
import { SpeakerStrip } from './components/SpeakerStrip.js';
import { VoiceButton } from './components/VoiceButton.js';
import { RecBadge, openStreamWindow } from './components/RecBadge.js';
import { applyLongRest, applyShortRest, fmtDuration, moonRules, partyMadnessDc, saveBonus } from '@dnd-table/shared';
import { DmCardHost } from './components/DmCards.js';
import { setDmFinder, useDmCards } from './dmCards.js';
import { openCharacterBuilder, openPlayGuide, useCharacterBuilder, usePlayGuide } from './characterBuilder.js';
import { GodsBanePanel } from './components/GodsBanePanel.js';
import { SoundboardButton } from './components/SoundboardPanel.js';
import { syncLoops } from './soundboard.js';

// Panels opened now and then are loaded on first use, so the first page load stays small.
const SettingsModal = lazy(() => import('./components/Settings.js').then((m) => ({ default: m.SettingsModal })));
const ScenarioPanel = lazy(() => import('./components/ScenarioPanel.js').then((m) => ({ default: m.ScenarioPanel })));
const BestiaryPanel = lazy(() => import('./components/BestiaryPanel.js').then((m) => ({ default: m.BestiaryPanel })));
const NpcPanel = lazy(() => import('./components/NpcPanel.js').then((m) => ({ default: m.NpcPanel })));
const ReferencePanel = lazy(() => import('./components/ReferencePanel.js').then((m) => ({ default: m.ReferencePanel })));
const MapLibrary = lazy(() => import('./components/MapLibrary.js').then((m) => ({ default: m.MapLibrary })));
const HomebrewPanel = lazy(() => import('./components/HomebrewPanel.js').then((m) => ({ default: m.HomebrewPanel })));
const TokenManager = lazy(() => import('./components/TokenManager.js').then((m) => ({ default: m.TokenManager })));
const HordePanel = lazy(() => import('./components/HordePanel.js').then((m) => ({ default: m.HordePanel })));
const TravelPanel = lazy(() => import('./components/TravelPanel.js').then((m) => ({ default: m.TravelPanel })));
const WorldInfluencePanel = lazy(() => import('./components/WorldInfluencePanel.js').then((m) => ({ default: m.WorldInfluencePanel })));
const HeirloomPanel = lazy(() => import('./components/HeirloomPanel.js').then((m) => ({ default: m.HeirloomPanel })));
const ShopPanel = lazy(() => import('./components/ShopPanel.js').then((m) => ({ default: m.ShopPanel })));
const EquipmentSrdPanel = lazy(() => import('./components/EquipmentSrdPanel.js').then((m) => ({ default: m.EquipmentSrdPanel })));

export function App() {
  const identity = useStore((s) => s.identity);
  // Narrow selectors: App must not re-render (and drag every child along) on each state push.
  const hasRoom = useStore((s) => !!s.room);
  const roomName = useStore((s) => s.room?.name);
  const rollLog = useStore((s) => s.room?.rollLog);
  const levelUp = useStore((s) => s.room?.levelUp);
  const sheetCount = useStore((s) => s.room?.sheets.length ?? 0);
  const levelUpOpen = useStore((s) => s.levelUpOpen);
  const levelUpClose = useStore((s) => s.levelUpClose);
  const status = useStore((s) => s.status);
  const error = useStore((s) => s.error);
  const me = useStore((s) => s.me());
  const [toast, setToast] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bestiaryOpen, setBestiaryOpen] = useState(false);
  const bestiaryFocus = useStore((s) => s.bestiaryFocus);
  const openBestiary = useStore((s) => s.openBestiary);
  const [npcOpen, setNpcOpen] = useState(false);
  const [worldOpen, setWorldOpen] = useState(false);
  const [hordeOpen, setHordeOpen] = useState(false);
  const [tokensOpen, setTokensOpen] = useState(false);
  const [travelOpen, setTravelOpen] = useState(false);
  const [refOpen, setRefOpen] = useState(false);
  const [scenarioOpen, setScenarioOpen] = useState(false);
  // Side panels stay mounted once opened: hiding keeps the chapter, scroll and tab for an instant reopen.
  const { finder: npcFinder, jump: scenarioJump } = useDmCards();
  useEffect(() => {
    if (!scenarioJump) return; // a card's "named in the scenario" link
    setRefOpen(false);
    setScenarioOpen(true);
  }, [scenarioJump]);
  const [refMounted, setRefMounted] = useState(false);
  const [scenarioMounted, setScenarioMounted] = useState(false);
  const [dockMounted, setDockMounted] = useState(false);
  if (refOpen && !refMounted) setRefMounted(true);
  if (scenarioOpen && !scenarioMounted) setScenarioMounted(true);
  const [mapsOpen, setMapsOpen] = useState(false);
  const [homebrewOpen, setHomebrewOpen] = useState(false);
  const [heirloomOpen, setHeirloomOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [eqSrdOpen, setEqSrdOpen] = useState(false);
  const [godsBaneOpen, setGodsBaneOpen] = useState(false);
  const godsBaneOn = useStore((s) => !!s.room?.godsBane?.enabled);
  // the sheet dock: remembered per viewer; first visit = open for players, closed for the DM
  const [dockPref, setDockPref] = useState<boolean | null>(() => {
    try {
      const v = localStorage.getItem('dnd.sheetDockOpen');
      return v == null ? null : v === '1';
    } catch {
      return null; // storage blocked
    }
  });
  const dockOpen = dockPref ?? me?.role !== 'dm';
  if (dockOpen && !dockMounted) setDockMounted(true);
  const setDockOpen = (f: (v: boolean) => boolean) => {
    const next = f(dockOpen);
    setDockPref(next);
    try {
      localStorage.setItem('dnd.sheetDockOpen', next ? '1' : '0');
    } catch {
      /* storage blocked */
    }
  };
  const combatReq = useStore((s) => s.openCombatReq);
  useEffect(() => {
    if (combatReq) setDockOpen(() => true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combatReq]);
  const isDm = me?.role === 'dm';
  const send = useStore((s) => s.send);
  const worldSeconds = useStore((s) => s.room?.worldSeconds ?? 0);
  const hasBuilder = useCharacterBuilder();
  const hasGuide = usePlayGuide();
  const [sfxVolume, setSfxVolumeState] = useState(getSfxVolume);

  // Auto sound effects: play a swing/impact sound for each NEW attack/damage roll-log entry that
  // arrives via synced room state (so everyone at the table hears it, not just the roller). The
  // ref starts at the current tail on mount/reconnect so existing history never replays.
  // The top HUD row wraps when it runs out of width (initiative drops to its own line): panels
  // below follow its real height through --hud-top instead of a fixed 58px.
  // The open left panel (lookup / scenario) publishes where it ends (--left-panel) so the token
  // inspector docked along the bottom starts after it instead of under it.
  useEffect(() => {
    const root = document.documentElement.style;
    let ro: ResizeObserver | null = null;
    let tries = 0;
    const find = () => document.querySelector<HTMLElement>('.panel-keep:not([hidden]) .reference-panel');
    const attach = (el: HTMLElement) => {
      const set = () => root.setProperty('--left-panel', `${Math.round(el.getBoundingClientRect().right + 8)}px`);
      set();
      ro = new ResizeObserver(set);
      ro.observe(el);
    };
    const iv = window.setInterval(() => {
      const el = find();
      if (el || ++tries > 25) window.clearInterval(iv); // the panel is lazy-loaded: wait for it
      if (el) attach(el);
    }, 120);
    if (!(refOpen || scenarioOpen)) {
      window.clearInterval(iv);
      root.removeProperty('--left-panel');
    }
    return () => {
      window.clearInterval(iv);
      ro?.disconnect();
      root.removeProperty('--left-panel');
    };
  }, [refOpen, scenarioOpen]);
  const hudObs = useRef<ResizeObserver | null>(null);
  const hudRef = (el: HTMLDivElement | null) => {
    hudObs.current?.disconnect();
    hudObs.current = null;
    if (!el) return document.documentElement.style.removeProperty('--hud-top');
    const sync = () => document.documentElement.style.setProperty('--hud-top', `${Math.ceil(el.offsetTop + el.offsetHeight + 8)}px`);
    hudObs.current = new ResizeObserver(sync);
    hudObs.current.observe(el);
    sync();
  };
  const lastSfxIdRef = useRef<string | null>(null);
  const sfxInitedRef = useRef(false);
  useEffect(() => {
    if (!rollLog) return;
    if (!sfxInitedRef.current) {
      sfxInitedRef.current = true;
      lastSfxIdRef.current = rollLog.length ? rollLog[rollLog.length - 1].id : null;
      return;
    }
    // If the last-seen id fell off the log (200-entry cap), don't guess — just resync silently
    // rather than replaying the whole visible log at once.
    const lastIdx = lastSfxIdRef.current ? rollLog.findIndex((e) => e.id === lastSfxIdRef.current) : -1;
    const fresh = lastIdx >= 0 ? rollLog.slice(lastIdx + 1) : [];
    for (const entry of fresh) playForRollLogEntry(entry);
    if (rollLog.length) lastSfxIdRef.current = rollLog[rollLog.length - 1].id;
  }, [rollLog]);

  useEffect(() => {
    if (bestiaryFocus) setBestiaryOpen(true);
  }, [bestiaryFocus]);

  // Soundboard background tracks: play what the room says is looping (late joiners too).
  const board = useStore((s) => s.room?.soundboard);
  useEffect(() => syncLoops(board), [board]);
  useEffect(() => () => syncLoops(undefined), []);

  useEffect(() => {
    if (!error) return;
    setToast(error);
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  // Everyone but the DM is told when a level-up round opens (once per round, also on reconnect).
  const levelUpId = levelUp?.id;
  const announcedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!levelUpId || announcedRef.current === levelUpId) return;
    announcedRef.current = levelUpId;
    if (isDm) return;
    setToast('⬆ DM đã mở thăng cấp! Bấm nút "LÊN CẤP" trên character sheet của bạn.');
    const t = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(t);
  }, [levelUpId, isDm]);

  if (!identity || !hasRoom || !me) {
    return <JoinScreen connecting={status === 'connecting'} />;
  }

  const sfxOn = sfxVolume > 0;
  const toggleSfx = () => {
    const next = sfxOn ? 0 : 0.5;
    setSfxVolume(next);
    setSfxVolumeState(next);
  };

  const dmItems: TopMenuItem[] = [
    {
      label: 'Quay buổi chơi',
      icon: <IconCamera />,
      group: 'Buổi chơi',
      title: 'Mở khung quay: bản đồ theo góc nhìn người chơi + khung nhân vật, ghi hình và tiếng (mic DM + Discord) vào thư mục quay',
      onClick: openStreamWindow,
    },
    { label: 'Di chuyển', icon: <IconCompass />, group: 'Buổi chơi', title: 'Cho cả nhóm đi tới một địa điểm (hoạt ảnh trên bản đồ thành phố, roll random encounter dọc đường); ghim địa điểm, sửa bảng encounter', onClick: () => setTravelOpen(true) },
    { label: 'Quái (Bestiary)', icon: <IconSkull />, group: 'Buổi chơi', onClick: () => setBestiaryOpen(true) },
    { label: 'Token trên bản đồ', icon: <IconPawns />, group: 'Buổi chơi', title: 'Danh sách token của cảnh: tìm, ẩn/hiện, xóa, phát hiện bản đúp của nhân vật', onClick: () => setTokensOpen(true) },
    ...(['short', 'long'] as const).map((kind) => ({
      label: kind === 'short' ? 'Nghỉ ngắn' : 'Nghỉ dài',
      icon: kind === 'short' ? <IconCampfire /> : <IconCrescent />,
      group: 'Cả nhóm',
      title:
        kind === 'short'
          ? 'Mọi nhân vật đang có token trong cảnh: hồi tài nguyên nghỉ ngắn (hit dice tự tiêu trên sheet), thời gian trôi 1 giờ'
          : 'Mọi nhân vật đang có token trong cảnh: hồi đầy HP, ô phép, tài nguyên, −1 exhaustion; thời gian trôi 8 giờ',
      onClick: () => {
        const st = useStore.getState().room;
        const party = (st?.sheets ?? []).filter((s) => s.tokenId && st?.tokens.some((t) => t.id === s.tokenId));
        if (!party.length) return window.alert('Chưa có nhân vật nào có token trong cảnh.');
        const what = kind === 'short' ? 'nghỉ ngắn (1 giờ)' : 'nghỉ dài (8 giờ)';
        if (!window.confirm(`Cho ${party.map((s) => s.name).join(', ')} ${what}?`)) return;
        // a moon may ask each character for a save before the long rest does anything
        const lr = kind === 'long' ? moonRules(st?.moon?.key)?.longRestSave : undefined;
        const sheltered = !!lr?.askShelter && window.confirm(`${st?.moon?.name}: cả nhóm nghỉ có mái che không? (có mái che thì không phải save)`);
        for (const s of party) {
          if (lr && !sheltered) {
            const d20 = 1 + Math.floor(Math.random() * 20);
            const total = d20 + saveBonus(s, lr.ability);
            const ok = d20 !== 1 && (d20 === 20 || total >= lr.dc);
            void useStore.getState().rollDice(`${s.name} · nghỉ dài dưới ${st?.moon?.name}: ${lr.ability.toUpperCase()} cứu d20 ${d20} → ${total} vs DC ${lr.dc} — ${ok ? 'được nghỉ' : 'KHÔNG hưởng lợi ích'}`, String(total));
            if (!ok) continue;
          }
          const next =
            kind === 'short'
              ? withSpeciesRest(withSubclassRest(applyShortRest(s), 'short'), 'short')
              : applyLongRest(s);
          send({ t: 'upsertSheet', sheet: next, base: s });
        }
        send({ t: 'passTime', seconds: kind === 'short' ? 3600 : 8 * 3600 });
        send({ t: 'restCinematic', rest: kind });
        // horde swarm: a party long rest is a night of the swarm — open the tracker to resolve it
        if (kind === 'long' && st?.horde?.settlements.some((x) => !x.lost)) setHordeOpen(true);
      },
    })),
    {
      label: 'Save madness',
      icon: <IconSpiral />,
      group: 'Cả nhóm',
      title: 'Bắt save madness cho mọi nhân vật người chơi đang có token trong cảnh',
      onClick: () => {
        const st = useStore.getState().room;
        const ids = (st?.tokens ?? []).filter((t) => st?.sheets.some((s) => s.tokenId === t.id)).map((t) => t.id);
        if (!ids.length) return;
        const dc = Number(window.prompt(`Madness cho ${ids.length} nhân vật: DC save WIS? (Madness DC theo cấp trung bình của nhóm)`, String(partyMadnessDc(st?.sheets ?? []))));
        if (!dc) return;
        const t = window.prompt('Cấp madness: 1 = ngắn hạn, 2 = dài hạn, 3 = vĩnh viễn', '1');
        send({ t: 'madnessSave', targetTokenIds: ids, dc, tier: t === '3' ? 'indefinite' : t === '2' ? 'long' : 'short', label: 'Madness' });
      },
    },
    ...(!levelUp
      ? [
          {
            label: 'Mở thăng cấp',
            icon: <IconLevelUp />,
            group: 'Cả nhóm',
            title: 'Mở thăng cấp: mọi người chơi nhận thông báo + nút "Lên cấp" trên sheet (tự roll HP)',
            onClick: () => {
              if (window.confirm('Mở thăng cấp cho TẤT CẢ người chơi? (mỗi người bấm 1 lần để lên 1 cấp)')) levelUpOpen();
            },
          },
        ]
      : []),
    {
      label: 'Qua',
      icon: <IconHourglass />,
      group: 'Thời gian',
      title: `Cho thời gian trong game trôi (madness hết hạn theo đồng hồ này). Đang ở: ${fmtDuration(worldSeconds) || '0'} từ đầu campaign`,
      chips: ([
        ['10 phút', '10p', 600],
        ['1 giờ', '1g', 3600],
        ['8 giờ (nghỉ dài)', '8g', 8 * 3600],
        ['1 ngày', '1 ngày', 86400],
        ['1 tuần', '1 tuần', 7 * 86400],
      ] as const).map(([lbl, short, sec]) => ({
        label: short,
        title: `Cho thời gian trong game trôi ${lbl}`,
        onClick: () => send({ t: 'passTime', seconds: sec }),
      })),
    },
    { label: "God's Bane", icon: <IconSword />, group: 'Chiến dịch', title: "Bảo vật nhóm (homebrew): bật/tắt, thức tỉnh, token kiếm, N, Cleaving Causality, người tuyên thệ", onClick: () => setGodsBaneOpen(true) },
    ...(NPC_CATALOG.length > 0 ? [{ label: 'NPC', icon: <IconHood />, group: 'Chiến dịch', title: 'NPC của campaign', onClick: () => setNpcOpen(true) }] : []),
    { label: 'Horde swarm', icon: <IconHorde />, group: 'Chiến dịch', title: 'Horde swarm: khu định cư cầm cự bằng supplies, mỗi long rest là một đêm horde tấn công (chỉ DM)', onClick: () => setHordeOpen(true) },
    { label: 'Ảnh hưởng thế giới', icon: <IconScales />, group: 'Chiến dịch', title: 'World influence: cán cân 1000 điểm giữa các thế lực, sự kiện và phản ứng (chỉ DM)', onClick: () => setWorldOpen(true) },
  ];

  // Owlbear-style shell: the map fills the window and everything else floats over it — action
  // icons top-left (menu, dice, sheet, lookup, DM tools), initiative top-centre, the party
  // top-right, map tools down the left edge (inside BattleMap), zoom bottom-right, and the
  // character sheet as a floating panel on the right (bottom on narrow screens).
  return (
    <div className="app">
      <div className="stage">
        <div className="map-area">
          <BattleMap />
          <div className="hud-top" ref={hudRef}>
            <div className="hud-pill hud-actions">
              <TopMenu
                label={<span className="hud-seal" aria-hidden />}
                title="Menu"
                caret={false}
                header={
                  <>
                    <strong>{roomName}</strong>
                    <span>
                      {me.name} · {me.role === 'dm' ? 'DM' : 'Người chơi'}
                    </span>
                  </>
                }
                items={[
                  { label: '⚙ Cài đặt', onClick: () => setSettingsOpen(true) },
                  { label: '✏ Đổi tên hiển thị', title: 'Tên mọi người trong phòng nhìn thấy', onClick: () => askRename(me.name) },
                  { label: sfxOn ? '🔇 Tắt âm thanh' : '🔊 Bật âm thanh', title: 'Mức âm lượng chỉnh trong Cài đặt', onClick: toggleSfx },
                  ...(hasBuilder
                    ? [{ label: '🧙 Tạo nhân vật (trang riêng)', title: 'Mở trang tạo nhân vật ở tab mới', onClick: openCharacterBuilder }]
                    : []),
                  ...(hasGuide ? [{ label: '📖 Hướng dẫn chơi', title: 'Cách dùng sheet và từng subclass (tab mới)', onClick: openPlayGuide }] : []),
                ]}
              />
              <DiceWindow />
              <SoundboardButton />
              <button
                className={dockOpen ? 'on' : ''}
                title={dockOpen ? 'Ẩn character sheet' : 'Hiện character sheet'}
                onClick={() => setDockOpen((v) => !v)}
              >
                <IconScroll />
                <span className="hud-label"> Sheet</span>
              </button>
              <TopMenu
                label={
                  <>
                    <IconTome />
                    <span className="hud-label"> Tra cứu</span>
                  </>
                }
                title="Tra cứu"
                items={[
                  {
                    label: refOpen ? '✓ Bảng tra cứu (SRD, web)' : 'Bảng tra cứu (SRD, web)',
                    on: refOpen,
                    title: 'Mở/đóng panel tra cứu',
                    onClick: () => {
                      setScenarioOpen(false);
                      setRefOpen((v) => !v);
                    },
                  },
                  { label: '🧪 Luật nhà / Homebrew', title: 'Vật phẩm / luật nhà tự chế', onClick: () => setHomebrewOpen(true) },
                  ...(HEIRLOOMS.length > 0 ? [{ label: '🏺 Bảo vật', title: 'Bảo vật mở khóa theo cấp', onClick: () => setHeirloomOpen(true) }] : []),
                  ...(godsBaneOn && !isDm
                    ? [{ label: "🗡 God's Bane", title: 'Lời thề, hào quang của kiếm, Cleaving Causality', onClick: () => setGodsBaneOpen(true) }]
                    : []),
                  { label: '🎒 Trang bị SRD', title: 'Trang bị SRD — gửi thẳng vào túi đồ nhân vật', onClick: () => setEqSrdOpen(true) },
                  { label: '🛒 Cửa hàng', title: isDm ? 'Mở / sửa cửa hàng, nhập hàng' : 'Mua đồ ở các cửa hàng đang mở', onClick: () => setShopOpen(true) },
                ]}
              />
              {isDm && (
                <>
                  <button
                    className={scenarioOpen ? 'on' : ''}
                    title="Kịch bản campaign (chỉ DM) — Bestiary nằm trong menu DM"
                    onClick={() => {
                      setRefOpen(false);
                      setScenarioOpen((v) => !v);
                    }}
                  >
                    <IconOpenBook />
                    <span className="hud-label"> Kịch bản</span>
                  </button>
                  <button className={npcFinder ? 'on' : ''} title="Thẻ NPC và phe phái, chỉ DM (Ctrl+K)" onClick={() => setDmFinder(!npcFinder)}>
                    <IconHood />
                    <span className="hud-label"> NPC</span>
                  </button>
                  <button title="Bản đồ & cảnh (thư viện theo chương)" onClick={() => setMapsOpen(true)}>
                    <IconMap />
                  </button>
                  <TopMenu
                    label={
                      <>
                        <IconDmScreen />
                        <span className="hud-label"> DM</span>
                      </>
                    }
                    title="Công cụ DM"
                    items={dmItems}
                  />
                </>
              )}
              {/* Level-up round in progress: its own highlighted button so the DM sees it and can close it. */}
              {isDm && levelUp && (
                <button
                  className="levelup-dm on"
                  title="Đang mở đợt thăng cấp — bấm để đóng đợt này"
                  onClick={() => {
                    if (window.confirm('Đóng đợt thăng cấp? Ai chưa bấm "Lên cấp" sẽ không bấm được nữa.')) levelUpClose();
                  }}
                >
                  ⬆ {levelUp.claimed.length}/{sheetCount} · đóng
                </button>
              )}
            </div>
            <div className="hud-pill hud-voice">
              <VoiceButton />
              <RecBadge />
            </div>
            <MoonChip />
            <LightChip />
            {isDm && <SpeakerStrip variant="top" onCard={(c) => c.sheetId && setDockOpen(() => true)} />}
            <PartyBar />
          </div>
          {status !== 'open' && (
            <div className="conn-banner" role="alert">
              Mất kết nối với bàn, đang nối lại… Thao tác lúc này sẽ không được gửi.
            </div>
          )}
          <DmPromptBanner />
          <ReactPromptBanner />
          <OaPromptBanner />
          <PickPromptBanner />
          {refMounted && (
            <div className="panel-keep" hidden={!refOpen}>
              <Suspense fallback={null}>
                <ReferencePanel onClose={() => setRefOpen(false)} />
              </Suspense>
            </div>
          )}
          {scenarioMounted && isDm && (
            <div className="panel-keep" hidden={!scenarioOpen}>
              <Suspense fallback={null}>
                <ScenarioPanel onClose={() => setScenarioOpen(false)} />
              </Suspense>
            </div>
          )}
          {(dockOpen || dockMounted) && <SheetDock hidden={!dockOpen} onClose={() => setDockOpen(() => false)} />}
          <HudBottom />
          <ContextMenuHost />
          <TokenArtHost />
          {isDm && <DmCardHost />}
        </div>
      </div>

      <Suspense fallback={null}>
      {settingsOpen && (
        <SettingsModal
          onClose={() => {
            setSettingsOpen(false);
            setSfxVolumeState(getSfxVolume()); // the volume slider lives in Settings
          }}
        />
      )}
      {bestiaryOpen && isDm && (
        <BestiaryPanel
          onClose={() => {
            setBestiaryOpen(false);
            openBestiary(null);
          }}
        />
      )}
      {npcOpen && isDm && <NpcPanel onClose={() => setNpcOpen(false)} />}
      {worldOpen && isDm && <WorldInfluencePanel onClose={() => setWorldOpen(false)} />}
      {hordeOpen && isDm && <HordePanel onClose={() => setHordeOpen(false)} />}
      {tokensOpen && isDm && <TokenManager onClose={() => setTokensOpen(false)} />}
      {travelOpen && isDm && <TravelPanel onClose={() => setTravelOpen(false)} />}
      {mapsOpen && isDm && <MapLibrary onClose={() => setMapsOpen(false)} />}
      {homebrewOpen && <HomebrewPanel onClose={() => setHomebrewOpen(false)} />}
      {heirloomOpen && <HeirloomPanel onClose={() => setHeirloomOpen(false)} />}
      {eqSrdOpen && <EquipmentSrdPanel onClose={() => setEqSrdOpen(false)} />}
      {shopOpen && <ShopPanel onClose={() => setShopOpen(false)} />}
      </Suspense>
      {godsBaneOpen && <GodsBanePanel onClose={() => setGodsBaneOpen(false)} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
