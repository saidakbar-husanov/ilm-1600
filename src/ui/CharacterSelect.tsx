import { useState } from 'react';
import { STUDENTS, STUDENT_BY_ID, type StudentDef } from '../content/characters';
import { MentorFace } from './common';

const COLOURS = ['#c2413a', '#2a6f8f', '#2d8a57', '#5a4fa3', '#d99a1e', '#13a39a', '#2350d8', '#3b3f46'];

/** Choose the student you play as, and an outfit colour. */
export function CharacterSelect({ current, colour, onPick, onCancel }: { current: string; colour: string; onPick: (id: StudentDef['id'], colour: string) => void; onCancel?: () => void }) {
  const [id, setId] = useState<StudentDef['id']>((STUDENT_BY_ID.has(current as StudentDef['id']) ? current : 'ruxshona') as StudentDef['id']);
  const [col, setCol] = useState(colour && current ? colour : STUDENT_BY_ID.get(id)!.look.outfit);
  const s = STUDENT_BY_ID.get(id)!;
  return (
    <div className="chooser" role="dialog" aria-label="Choose your character">
      <div className="chooser-card">
        <h2>Who are you playing as?</h2>
        <p className="fine">You’ll walk through every city as this character. The others become your classmates on the journey.</p>
        <div className="roster" role="radiogroup" aria-label="Characters">
          {STUDENTS.map((st) => (
            <button key={st.id} role="radio" aria-checked={st.id === id} className={`pick ${st.id === id ? 'on' : ''}`} onClick={() => { setId(st.id); setCol(st.look.outfit); }}>
              <MentorFace m={{ role: 'spark', name: st.name, title: '', intro: '', look: { ...st.look, outfit: st.id === id ? col : st.look.outfit } }} size={72} />
              <strong>{st.name}</strong>
              <span className="fine">{st.tagline}</span>
            </button>
          ))}
        </div>
        <div className="row">
          <span className="fine">Outfit</span>
          {COLOURS.map((c) => <button key={c} className={`swatch ${col === c ? 'on' : ''}`} style={{ background: c }} aria-label={`Outfit colour ${c}`} aria-pressed={col === c} onClick={() => setCol(c)} />)}
        </div>
        <div className="row">
          <button className="btn primary big" onClick={() => onPick(id, col)}>Play as {s.name}</button>
          {onCancel && <button className="link" onClick={onCancel}>Cancel</button>}
        </div>
      </div>
    </div>
  );
}
