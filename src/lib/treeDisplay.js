export const treeStyles = {photo:'写真家系図',formal:'縦書き家系図'};
const choices = {
  nameMode:['full','given','auto'], era:['gregorian','japanese'],
  birth:['off','year','date'], death:['off','year','date'],
  orientation:['auto','portrait','landscape'], placement:['auto','side','below'],
  paperSize:['auto','A4','A3','A2','A1','A0','BOOK','custom'], split:[true,false],
  brand:[true,false],japaneseDate:[true,false],
  showUnion:[true,false],showMaiden:[true,false], showAge:[true,false],
};
export function styleDefaults(style) {
  const date = style==='photo' ? 'date' : 'year';
  return {showUnion:style==='classic',nameMode:style==='formal'?'auto':'full',showMaiden:style!=='photo',
    birth:date,death:date,showAge:style!=='formal',era:style==='formal'?'japanese':'gregorian'};
}
export function readPreferences(saved,initial='photo') {
  const fallback=initial==='formal'?'formal':'photo';
  const style=Object.hasOwn(treeStyles,saved?.style)?saved.style:fallback;
  // Keep archived settings for rollback without applying them to a different style.
  const sourceStyle=saved?.style==='classic'?'classic':style;
  const profiles={};
  for(const key of [...Object.keys(treeStyles),'classic']) {
    const source=saved?.profiles?.[key] ?? (!saved?.profiles && key===sourceStyle ? saved : null);
    profiles[key]=styleDefaults(key);
    if (Array.isArray(source?.custom) && source.custom.length===2 && source.custom.every(x=>Number(x)>=148 && Number(x)<=1600))
      profiles[key].custom=source.custom;
    for(const [prop,values] of Object.entries(choices))
      if(values.includes(source?.[prop])) profiles[key][prop]=source[prop];
  }
  return {style,profiles};
}
export function updatePreferences(state,key,value) {
  if(key==='style') return Object.hasOwn(treeStyles,value)?{...state,style:value}:state;
  const {style,profiles}=state;
  if(key!=='reset' && key!=='custom' && !choices[key]?.includes(value)) return state;
  return {style,profiles:{...profiles,[style]:key==='reset'?styleDefaults(style):{...profiles[style],[key]:value}}};
}
