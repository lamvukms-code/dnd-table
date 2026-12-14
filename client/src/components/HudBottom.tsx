import { memo, useState } from 'react';
import { SKILLS, skillBonus, type CharacterSheet } from '@dnd-table/shared';
import { useStore } from '../store.js';
import { InitiativeBar } from './InitiativeBar.js';
import { SKILL_LABEL_VI } from './SheetDock.js';

const SKILL_EN: Record<string, string> = {
  acrobatics: 'Acrobatics',
  'animal-handling': 'Animal Handling',
  arcana: 'Arcana',
  athletics: 'Athletics',
  deception: 'Deception',
  history: 'History',
  insight: 'Insight',
  intimidation: 'Intimidation',
  investigation: 'Investigation',
  medicine: 'Medicine',
  nature: 'Nature',
  perception: 'Perception',
  performance: 'Performance',
  persuasion: 'Persuasion',
  religion: 'Religion',
  'sleight-of-hand': 'Sleight of Hand',
  stealth: 'Stealth',
  survival: 'Survival',
};
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/**
 * The band along the bottom of the map: the initiative order sits here (above a token's stat block
 * when that is docked at the bottom). Outside combat it folds to a small arrow tab that opens the
 * skill names in English and Vietnamese — what to call for at the table, whichever a player knows
 * — with each character's bonus; the DM also gets the button that opens the initiative tools.
 */
function HudBottomImpl() {
  const isDm = useStore((s) => s.isDm());
  const meId = useStore((s) => s.participantId);
  const count = useStore((s) => s.room?.initiative.entries.length ?? 0);
  const sheets = useStore((s) => s.room?.sheets);
  const [initOpen, setInitOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);

  if (count > 0 || initOpen) {
    return (
      <div className="hud-bottom">
        <InitiativeBar />
        {count === 0 && (
          <button className="hb-fold" title="Thu thanh initiative (đang trống)" onClick={() => setInitOpen(false)}>
            ▾
          </button>
        )}
      </div>
    );
  }
  const party: CharacterSheet[] = (sheets ?? []).filter((s) =>
    isDm ? (s.kind ?? 'pc') === 'pc' && !s.hiddenFromPlayers : s.ownerId === meId,
  );
  return (
    <div className="hud-bottom">
      {skillsOpen && <SkillNames party={party} onClose={() => setSkillsOpen(false)} />}
      <div className="hb-tab">
        <button className={skillsOpen ? 'on' : ''} title="Tên kỹ năng: tiếng Anh / tiếng Việt" aria-expanded={skillsOpen} onClick={() => setSkillsOpen((v) => !v)}>
          {skillsOpen ? '▾' : '▴'} Kỹ năng
        </button>
        {isDm && (
          <button title="Mở thanh initiative (tung, thêm lượt, bắt đầu combat)" onClick={() => setInitOpen(true)}>
            ⚔ Initiative
          </button>
        )}
      </div>
    </div>
  );
}

function SkillNames({ party, onClose }: { party: CharacterSheet[]; onClose: () => void }) {
  const [q, setQ] = useState('');
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  const keys = Object.keys(SKILLS).filter((k) => !q.trim() || norm(`${SKILL_EN[k]} ${SKILL_LABEL_VI[k] ?? ''}`).includes(norm(q.trim())));
  return (
    <div className="hb-skills" role="dialog" aria-label="Tên kỹ năng">
      <div className="hb-skills-head">
        <b>Tên kỹ năng</b>
        <input placeholder="Tìm (Anh / Việt)…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="link" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="hb-skills-scroll">
        <table>
          <thead>
            <tr>
              <th>English</th>
              <th>Tiếng Việt</th>
              <th />
              {party.map((s) => (
                <th key={s.id} className="hb-pc" title={s.name}>
                  {s.name.split(/\s+/)[0]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k}>
                <td className="hb-en">{SKILL_EN[k]}</td>
                <td className="hb-vi">{SKILL_LABEL_VI[k]}</td>
                <td className="hb-ab">{SKILLS[k].toUpperCase()}</td>
                {party.map((s) => {
                  const prof = s.skillExpertise?.includes(k) || s.skillProficiencies?.includes(k);
                  return (
                    <td key={s.id} className={`hb-pc ${prof ? 'prof' : ''}`} title={prof ? 'Thành thạo' : undefined}>
                      {signed(skillBonus(s, k))}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export const HudBottom = memo(HudBottomImpl);
