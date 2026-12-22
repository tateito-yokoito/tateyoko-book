import React, { createContext, useContext } from 'react';
import { avatarStage, familyAvatarStages } from './lib/avatarStage.js';
import './family-avatar.css';

export { avatarStage };

const AvatarFamilyContext = createContext({ people: [], relations: [] });

export function FamilyAvatarProvider({ selfId, people, relations, children }) {
  const stages = React.useMemo(() => familyAvatarStages(selfId, people, relations), [selfId, people, relations]);
  return <AvatarFamilyContext.Provider value={{ people, relations, stages }}>{children}</AvatarFamilyContext.Provider>;
}

const spriteColumns = { male: 441, female: 735, neutral: 1035 };
const spriteRows = { child: 255, young: 453, adult: 622, mature: 779, senior: 925 };
// The silhouettes are offset inside the source image's dotted guide circles.
// Center the visible figures, not those guides.
const unknownCenters = { male: { x: 441, y: 1090 }, female: { x: 732, y: 1090 },
  neutral: { x: 1030, y: 1092 } };
// Crop inside each illustration circle so artwork from neighboring rows stays
// hidden. The senior illustration is centered at 925, above the dotted guide.
const illustrationCropSize = 144;
const unknownCropSize = 130;

export default function FamilyAvatar({ person, className = '' }) {
  const { people, relations, stages } = useContext(AvatarFamilyContext);
  if (person?.portrait_url) return <img className={`family-avatar ${className}`.trim()}
    src={person.portrait_url} width="512" height="512" alt=""/>;
  const stage = avatarStage(person, new Date(), relations, people, stages);
  const style = person?.gender === 'female' ? 'female' : person?.gender === 'male' ? 'male' : 'neutral';
  const { x, y } = stage === 'unknown' ? unknownCenters[style]
    : { x: spriteColumns[style], y: spriteRows[stage] };
  const cropSize = stage === 'unknown' ? unknownCropSize : illustrationCropSize;
  return <span className={`family-avatar family-avatar-illustration ${className}`.trim()}
    role="img" aria-label={stage === 'unknown' ? '年齢未登録の人物のイラスト' : '人物のイラスト'}>
    <img src="/assets/family-avatar-final-20261123.png" alt="" aria-hidden="true"
      style={{ width: `${1306 / cropSize * 100}%`,
        left: `${(0.5 - x / cropSize) * 100}%`, top: `${(0.5 - y / cropSize) * 100}%` }}/>
  </span>;
}
