import { useState } from 'react';
import {
  usedThisTurn,
  armedSmite,
  armSmite,
  disarmSmite,
  effectActive,
  featFeatureDefs,
  featureRiders,
  hasDivineSmite,
  replacedClassFeatureIds,
  SMITE_RIDER_ID,
  smiteDice,
  smiteFreeLeft,
  smiteSlotLevels,
  subclassUsesMax,
  type CharacterSheet,
  type DamageRider,
} from '@dnd-table/shared';
import { SUBCLASS_DEFS } from '../../subclassData.js';
import { useStore } from '../../store.js';
import { nanoIdish } from '../../util.js';
import { DamageTypeSelect } from '../DefensesEditor.js';

const SCOPE_VI: Record<string, string> = {
  weapon: 'đòn vũ khí',
  melee: 'đòn cận chiến',
  ranged: 'đòn tầm xa',
  unarmed: 'tay không',
  spell: 'đòn phép',
  any: 'mọi đòn',
};

/** Common sheet-level extra damage. Target marks (Hunter's Mark, Hex) live on the target bar instead. */
/** `featureId`: hidden when a subclass has replaced that class feature. */
const PRESETS: (Omit<DamageRider, 'id' | 'enabled'> & { note?: string; featureId?: string })[] = [
  { name: 'Divine Smite', dice: '2d8', type: 'radiant', scope: 'melee', once: true, note: '+1d8 mỗi cấp ô phép trên 1; +1d8 với fiend/undead', featureId: 'paladin-smite' },
  { name: 'Divine Favor', dice: '1d4', type: 'radiant', scope: 'weapon' },
  { name: 'Holy Weapon', dice: '2d8', type: 'radiant', scope: 'weapon' },
  { name: 'Elemental Weapon', dice: '1d4', type: 'fire', scope: 'weapon', note: 'đổi loại sát thương theo lựa chọn' },
  { name: 'Flame Tongue', dice: '2d6', type: 'fire', scope: 'melee' },
  { name: 'Frost Brand', dice: '1d6', type: 'cold', scope: 'melee' },
  { name: 'Dragon Slayer (vs rồng)', dice: '3d6', type: 'same', scope: 'weapon', once: true },
  { name: 'Giant Slayer (vs khổng lồ)', dice: '2d6', type: 'same', scope: 'weapon', once: true },
];

/**
 * "Sát thương thêm" above the attack rows, in one place:
 *  - your own riders (magic weapon, Divine Favor, Smite…) as on/off chips — "1 lần" ones switch
 *    themselves off once the next attack's damage is rolled, so nothing keeps adding by mistake;
 *  - class/subclass feature riders: standing ones listed as automatic, once-per-turn ones as toggles.
 * ✎ opens a compact manager with presets.
 */
export function FeatureRiderBar({ sheet, commit }: { sheet: CharacterSheet; commit: (s: CharacterSheet) => void }) {
  const [managing, setManaging] = useState(false);
  const feats = featureRiders(sheet);
  // effects on the character's own token: riders tied to a dance / stance need it on
  const initiative = useStore((s) => s.room?.initiative);
  const selfEffects = useStore((s) => (sheet.tokenId ? s.room?.tokens.find((t) => t.id === sheet.tokenId)?.effects : undefined));
  // the built-in Divine Smite rider is driven by its own control, not the chips / manager
  const allMine = sheet.damageRiders ?? [];
  const mine = allMine.filter((r) => r.id !== SMITE_RIDER_ID);
  const smite = hasDivineSmite(sheet) && !replacedClassFeatureIds(sheet).has('paladin-smite');
  const armed = new Set(sheet.featureRidersArmed ?? []);
  const used = sheet.subclassUses ?? {};
  const smiteRider = allMine.find((r) => r.id === SMITE_RIDER_ID);
  const setRiders = (r: DamageRider[]) => commit({ ...sheet, damageRiders: smiteRider ? [...r, smiteRider] : r });
  const upd = (id: string, patch: Partial<DamageRider>) => setRiders(mine.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  /** The feature whose use pool a rider spends: its own, or its `usesFrom` feature's. */
  function poolOf(featureId: string) {
    const all = [...SUBCLASS_DEFS, ...featFeatureDefs(sheet)];
    const def = all.find((d) => d.id === featureId);
    const from = def?.usesFrom ? all.find((d) => d.id === def.usesFrom && d.uses) : undefined;
    return from ?? def;
  }

  function toggleFeat(id: string, featureId: string, spendsUse?: boolean, spendsPactSlot?: boolean, group?: string) {
    const on = armed.has(id);
    // a smite fed by a Pact Magic slot: arming spends one, un-arming before the swing gives it back
    let pactSlots = sheet.pactSlots;
    if (spendsPactSlot && pactSlots) {
      if (!on && pactSlots.used >= pactSlots.max && !window.confirm('Hết ô Pact Magic. Vẫn bật?')) return;
      pactSlots = { ...pactSlots, used: Math.max(0, Math.min(pactSlots.max, pactSlots.used + (on ? -1 : 1))) };
    }
    let next = on ? [...armed].filter((x) => x !== id) : [...armed, id];
    let uses = { ...used };
    // alternatives (same group): arming one disarms the others and gives their use back
    if (!on && group) {
      for (const o of feats) {
        if (o.id === id || o.rider.group !== group || !next.includes(o.id)) continue;
        next = next.filter((x) => x !== o.id);
        const op = o.rider.spendsUse ? poolOf(o.featureId) : undefined;
        if (op) uses = { ...uses, [op.id]: Math.max(0, (uses[op.id] ?? 0) - 1) };
      }
    }
    if (spendsUse) {
      const def = poolOf(featureId);
      if (def) {
        const max = def.uses ? subclassUsesMax(def.uses.max, sheet) : 0;
        const u = uses[def.id] ?? 0;
        if (!on && max && u >= max && !window.confirm(`${def.name}: đã hết lượt dùng. Vẫn bật?`)) return;
        // arming spends a use, un-arming before the swing gives it back
        uses = { ...uses, [def.id]: Math.max(0, u + (on ? -1 : 1)) };
      }
    }
    commit({ ...sheet, featureRidersArmed: next, subclassUses: uses, ...(spendsPactSlot ? { pactSlots } : {}) });
  }

  const typeText = (t: string) => (t.startsWith('random:') ? ' (loại ngẫu nhiên)' : t && t !== 'same' ? ` ${t}` : '');

  return (
    <div className="rider-bar">
      <div className="feature-riders">
        <span className="rb-title">Sát thương thêm</span>
        {smite && <SmiteControl sheet={sheet} commit={commit} />}
        {mine.map((r) => (
          <button
            key={r.id}
            className={`cf-btn fr-chip ${r.enabled ? 'on' : ''}`}
            title={`${SCOPE_VI[r.scope ?? 'weapon']}${r.once ? ' · 1 lần: tự tắt sau đòn kế' : ' · cộng mọi đòn khi bật'}`}
            onClick={() => upd(r.id, { enabled: !r.enabled })}
          >
            {r.once ? '⚔' : '✦'} {r.name} +{r.dice}
            {typeText(r.type)}
            {r.once && <em className="fr-once"> 1 lần</em>}
          </button>
        ))}
        {feats.map((r) => {
          const cond = [SCOPE_VI[r.rider.scope ?? 'weapon'], r.rider.whileRaging ? 'khi Rage' : ''].filter(Boolean).join(', ');
          if (!r.rider.armed) {
            const inactive = r.rider.whileRaging && !sheet.raging;
            return (
              <span key={r.id} className={`fr-chip auto ${inactive ? 'off' : ''}`} title={`Năng lực: tự cộng vào ${cond}`}>
                ✦ {r.label} +{r.dice}
                {typeText(r.type)}
                <em> · tự động{inactive ? ' (chưa Rage)' : ''}</em>
              </span>
            );
          }
          const on = armed.has(r.id);
          const needs = [r.rider.whileEffect?.length ? r.rider.whileEffect.join(' / ') : '', r.rider.whileRaging ? 'Rage' : ''].filter(Boolean).join(' + ');
          const spent = !!r.rider.oncePerTurn && usedThisTurn(sheet, `rider:${r.label}`, initiative);
          const blocked = (!!r.rider.whileEffect?.length && !effectActive(selfEffects, r.rider.whileEffect)) || (!!r.rider.whileRaging && !sheet.raging) || spent;
          return (
            <button
              key={r.id}
              className={`cf-btn fr-chip ${on && !blocked ? 'on' : ''}`}
              disabled={blocked && !on}
              title={
                spent
                  ? 'Đã dùng lượt này (1 lần mỗi lượt) — bật lại được từ lượt sau'
                  : blocked
                  ? `Chỉ bật được khi đang có ${needs} (bấm Rage / nút điệu / tư thế đó trước)${on ? ' — đang bật nhưng không cộng vào đòn; bấm để tắt' : ''}`
                  : `Năng lực, 1 lần/lượt: bật trước khi tung ${cond}${r.rider.spendsUse ? ' (tốn 1 lượt dùng)' : ''}${needs ? ` · cần ${needs}` : ''}`
              }
              onClick={() => toggleFeat(r.id, r.featureId, r.rider.spendsUse, r.rider.spendsPactSlot, r.rider.group)}
            >
              ⚔ {r.label}
              {r.rider.attackMod ? ` ${r.rider.attackMod > 0 ? '+' : ''}${r.rider.attackMod} trúng /` : ''} +{r.dice}
              {typeText(r.type)}
              <em className="fr-once"> 1 lần{spent ? ' · đã dùng lượt này' : blocked ? ' · chưa bật' : ''}</em>
            </button>
          );
        })}
        {mine.length === 0 && feats.length === 0 && !smite && <span className="hint">không có</span>}
        <button className="link rb-manage" onClick={() => setManaging((v) => !v)} title="Thêm / sửa nguồn sát thương thêm của bạn">
          {managing ? '✓ xong' : '✎ quản lý'}
        </button>
      </div>

      {managing && (
        <div className="rb-manager">
          <p className="hint">
            Bật chip ở trên trước khi đánh. “1 lần” = tự tắt sau khi tung sát thương đòn kế (Smite, đòn đặc biệt); bỏ chọn = cộng mọi đòn
            khi đang bật (vũ khí phép, Divine Favor). Dấu ấn lên mục tiêu (Hunter's Mark, Hex) đặt ở ô 🎯 Mục tiêu.
          </p>
          {mine.map((r) => (
            <div key={r.id} className="rb-row">
              <input className="rider-name" value={r.name} placeholder="Tên" onChange={(e) => upd(r.id, { name: e.target.value })} />
              <input className="xd-dice" value={r.dice} placeholder="1d4" onChange={(e) => upd(r.id, { dice: e.target.value })} />
              <DamageTypeSelect value={r.type === 'same' ? '' : r.type} onChange={(v) => upd(r.id, { type: v ?? 'same' })} />
              <select value={r.scope ?? 'weapon'} onChange={(e) => upd(r.id, { scope: e.target.value as DamageRider['scope'] })} title="Đòn nào được cộng">
                {Object.entries(SCOPE_VI).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              <label className="chk" title="Tự tắt sau đòn kế">
                <input type="checkbox" checked={!!r.once} onChange={(e) => upd(r.id, { once: e.target.checked })} />1 lần
              </label>
              <button className="link" title="Xóa" onClick={() => setRiders(mine.filter((x) => x.id !== r.id))}>
                ✕
              </button>
            </div>
          ))}
          <div className="rb-add">
            <select
              value=""
              onChange={(e) => {
                const p = PRESETS.find((x) => x.name === e.target.value);
                if (!p) return;
                const { note: _n, featureId: _f, ...rest } = p;
                setRiders([...mine, { id: nanoIdish(), enabled: !p.once, ...rest }]);
              }}
            >
              <option value="">+ Thêm từ mẫu…</option>
              {PRESETS.filter((p) => !(p.featureId === 'paladin-smite' && smite) && (!p.featureId || !replacedClassFeatureIds(sheet).has(p.featureId))).map((p) => (
                <option key={p.name} value={p.name} title={p.note}>
                  {p.name} (+{p.dice}
                  {typeText(p.type)}
                  {p.once ? ', 1 lần' : ''})
                </option>
              ))}
            </select>
            <button onClick={() => setRiders([...mine, { id: nanoIdish(), name: 'Nguồn mới', dice: '1d4', type: 'same', scope: 'weapon', enabled: true }])}>
              + Tự nhập
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Divine Smite, built in for Paladin 2+: pick a slot level (or the free cast) and arm it before the
 * damage roll. Arming spends the slot, ✕ before the swing gives it back, the damage roll uses it up.
 */
function SmiteControl({ sheet, commit }: { sheet: CharacterSheet; commit: (s: CharacterSheet) => void }) {
  const armed = armedSmite(sheet);
  const levels = smiteSlotLevels(sheet);
  const free = smiteFreeLeft(sheet);
  const [pick, setPick] = useState<string>('');
  const choice = pick && (pick === 'free' ? free : levels.includes(Number(pick))) ? pick : free ? 'free' : String(levels[0] ?? '');
  if (armed)
    return (
      <span className="fr-chip on smite-chip" title="Đã bật: cộng vào đòn cận chiến / tay không kế tiếp rồi tự tắt. Bấm ✕ trước khi tung để hoàn lại ô phép.">
        ⚔ {armed.name} +{armed.dice} radiant
        <em className="fr-once"> 1 lần · +1d8 nếu fiend/undead</em>
        <button className="link" onClick={() => commit(disarmSmite(sheet))} title="Tắt và hoàn lại ô phép / lượt miễn phí">
          ✕
        </button>
      </span>
    );
  const none = !free && !levels.length;
  return (
    <span className="fr-chip smite-chip" title="Divine Smite: sau khi trúng đòn cận chiến / tay không, tốn 1 ô phép: 2d8 radiant +1d8 mỗi cấp ô trên 1 (+1d8 với fiend/undead). Paladin's Smite: 1 lần miễn phí mỗi nghỉ dài.">
      ⚔ Divine Smite
      <select value={choice} onChange={(e) => setPick(e.target.value)} disabled={none}>
        {free && <option value="free">miễn phí (1/nghỉ dài) · {smiteDice(1)}</option>}
        {levels.map((l) => (
          <option key={l} value={l}>
            ô cấp {l} · {smiteDice(l)}
          </option>
        ))}
        {none && <option value="">hết ô phép</option>}
      </select>
      <button
        className="cf-btn"
        disabled={none || !choice}
        onClick={() => {
          const next = armSmite(sheet, choice === 'free' ? 'free' : Number(choice));
          if (next) commit(next);
        }}
      >
        Bật
      </button>
    </span>
  );
}
