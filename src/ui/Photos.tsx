import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CITY_BY_ID } from '../content/cities';
import { PHOTOS, photosFor, photoUrl, SCENE_REFERENCES, type PlacePhoto } from '../content/photos';
import type { CityId } from '../engine/types';
import { Icon } from './common';

/** Small "real place" thumbnail for a landmark card; hidden when there is no photo or it can't load. */
export function PhotoThumb({ city, landmark, onOpen }: { city: CityId; landmark: string; onOpen: (photos: PlacePhoto[]) => void }) {
  const list = photosFor(city, landmark);
  const first = list[0];
  const [broken, setBroken] = useState(false);
  if (!first || !first.landmarks.includes(landmark) || broken) return null;
  return (
    <button className="photo-thumb" onClick={() => onOpen(list)} aria-label={`See the real place: ${first.title} (photo by ${first.photographer})`} title={`${first.title} — photo by ${first.photographer}`}>
      <img src={photoUrl(first.id, true)} alt="" loading="lazy" onError={() => setBroken(true)} />
      <span className="photo-badge"><Icon name="photo" size={13} />{list.length > 1 ? list.length : ''}</span>
    </button>
  );
}

function Credit({ p }: { p: PlacePhoto }) {
  return (
    <p className="photo-credit">
      Photo: {p.photographer} · <a href={p.licenseUrl} target="_blank" rel="noopener noreferrer license">{p.license}</a> · <a href={p.source} target="_blank" rel="noopener noreferrer">Source</a>
      {p.ilmEdits && <span className="fine"> · Edited: {p.packEdits.replace(/\.$/, '')}; {p.ilmEdits}.</span>}
    </p>
  );
}

/** Full-screen photo viewer with credits on every photo. */
export function PhotoViewer({ photos, start = 0, onClose }: { photos: PlacePhoto[]; start?: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const p = photos[i];
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setI((x) => (x + 1) % photos.length);
      if (e.key === 'ArrowLeft') setI((x) => (x - 1 + photos.length) % photos.length);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [photos.length, onClose]);
  if (!p) return null;
  return createPortal(
    <div className="scrim photo-scrim" onClick={onClose}>
      <figure className="photo-viewer" role="dialog" aria-modal="true" aria-label={`Photo: ${p.title}`} onClick={(e) => e.stopPropagation()}>
        <header className="row between">
          <div><p className="kicker">{CITY_BY_ID.get(p.city)?.name} · the real place</p><h3>{p.title}</h3></div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </header>
        <div className="photo-stage">
          <img key={p.id} src={photoUrl(p.id)} alt={p.title} width={p.w} height={p.h} />
          {photos.length > 1 && <>
            <button className="icon-btn photo-prev" onClick={() => setI((i - 1 + photos.length) % photos.length)} aria-label="Previous photo"><Icon name="back" /></button>
            <button className="icon-btn photo-next" onClick={() => setI((i + 1) % photos.length)} aria-label="Next photo"><Icon name="next" /></button>
          </>}
        </div>
        <figcaption><Credit p={p} />{photos.length > 1 && <span className="fine">{i + 1} / {photos.length}</span>}</figcaption>
      </figure>
    </div>,
    document.querySelector('.game') ?? document.body,
  );
}

/** Every photo with its credit, plus the photos that only shaped the 3D scenes. */
export function PhotoCredits() {
  const [open, setOpen] = useState<{ list: PlacePhoto[]; i: number } | null>(null);
  const cities = [...new Set(PHOTOS.map((p) => p.city))];
  return (
    <div className="photo-credits">
      <p className="fine">Photographs of the real places, used with their authors’ licences. Tap a photo to see it full size. Other photos were used only as references for the 3D city scenes. Signs, logos and artworks that appear in a photo are not covered by the photographer’s licence.</p>
      {cities.map((c) => {
        const shown = PHOTOS.filter((p) => p.city === c && p.shown);
        const ref = PHOTOS.filter((p) => p.city === c && !p.shown);
        return (
          <section key={c}>
            <h4>{CITY_BY_ID.get(c)?.name}</h4>
            <ul className="plain photo-list">
              {shown.map((p, i) => (
                <li key={p.id}>
                  <button className="photo-mini" onClick={() => setOpen({ list: shown, i })} aria-label={`Open ${p.title}`}><img src={photoUrl(p.id, true)} alt="" loading="lazy" /></button>
                  <div><strong>{p.title}</strong> <span className="fine">({p.id})</span><Credit p={p} /></div>
                </li>
              ))}
              {ref.map((p) => (
                <li key={p.id}>
                  <span className="photo-mini ref" aria-hidden="true"><Icon name="photo" /></span>
                  <div><strong>{p.title}</strong> <span className="fine">({p.id})</span><p className="photo-credit">Photo: {p.photographer} · <a href={p.licenseUrl} target="_blank" rel="noopener noreferrer license">{p.license}</a> · <a href={p.source} target="_blank" rel="noopener noreferrer">Source</a></p><p className="fine">{p.note}</p></div>
                </li>
              ))}
            </ul>
            {SCENE_REFERENCES.filter((s) => s.city === c).map((s) => <p key={s.scene} className="fine"><strong>{s.scene}</strong> (3D) was modelled from {s.photos.join(', ')}: {s.used}</p>)}
          </section>
        );
      })}
      {open && <PhotoViewer photos={open.list} start={open.i} onClose={() => setOpen(null)} />}
    </div>
  );
}
